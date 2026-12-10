import mimetypes

from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view, parser_classes, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from ai_engine.services import AIServiceError
from ai_engine.views import ai_failure

from . import mock_exam
from .config import SKILLS
from .models import SkillResult
from .services import (
    AI_SKILLS, AUTO_SKILLS, LevelError, attempt_json, grade_result, open_attempt, progress_json,
    result_json, speaking_dir, start_attempt, start_skill, submit_auto_skill, submit_speaking, submit_writing,
)

MAX_RECORDING_BYTES = 12 * 1024 * 1024
AUDIO_EXT = {'audio/webm': '.webm', 'video/webm': '.webm', 'audio/ogg': '.ogg', 'audio/mp4': '.m4a',
             'audio/mpeg': '.mp3', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/aac': '.aac', 'audio/x-m4a': '.m4a'}


class ExamThrottle(ScopedRateThrottle):
    scope_attr = 'throttle_scope'


def _error(exc: LevelError):
    return Response({'error': exc.message}, status=exc.status)


@api_view(['GET'])
def my_level(request):
    """Current level, ladder, thresholds, the open mock exam and the attempt history."""
    return Response(progress_json(request.user))


@api_view(['POST'])
@throttle_classes([ExamThrottle])
def start_mock(request):
    """Open the mock exam for the learner's current level. The body cannot choose a level."""
    try:
        attempt = start_attempt(request.user)
    except LevelError as exc:
        return _error(exc)
    return Response(attempt_json(attempt), status=status.HTTP_201_CREATED)


@api_view(['POST'])
@throttle_classes([ExamThrottle])
def start_skill_view(request, skill):
    """Start (or resume) one skill and receive its questions. Answers are never included."""
    try:
        result, created = start_skill(request.user, skill)
    except LevelError as exc:
        return _error(exc)
    return Response(
        {'result': result_json(result, full=False), 'resumed': not created, 'content': mock_exam.skill_payload(skill)},
        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
    )


def _save_recordings(request, result):
    """Validate and store the uploaded speaking recordings (field name: audio_<taskId>)."""
    tasks = mock_exam.exam()['speaking']['tasks']
    folder = speaking_dir(request.user.pk, result.pk)
    saved = {}
    for task in tasks:
        upload = request.FILES.get(f"audio_{task['id']}")
        if upload is None:
            continue
        mime = (upload.content_type or '').split(';')[0].strip().lower()
        if mime not in AUDIO_EXT:
            raise LevelError(f'Unsupported audio type for {task["id"]}.', 415)
        if upload.size > MAX_RECORDING_BYTES:
            raise LevelError('A recording is too large (max 12 MB).', 413)
        if upload.size < 200:
            continue  # an empty recording counts as not answered
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / f"{task['id']}{AUDIO_EXT[mime]}"
        with open(path, 'wb') as fh:
            for chunk in upload.chunks():
                fh.write(chunk)
        saved[task['id']] = {'path': str(path), 'mime': mime, 'size': upload.size}
    return saved


def _graded_response(request, skill, result):
    """Grade a stored Writing/Speaking submission; if the AI is down the submission is kept and can be retried."""
    try:
        result = grade_result(request.user, skill)
    except AIServiceError as exc:
        body = ai_failure(exc).data
        return Response({**body, 'pending': True, 'result': result_json(result, full=False)}, status=status.HTTP_202_ACCEPTED)
    return Response(result_json(result))


@api_view(['POST'])
@parser_classes([JSONParser, MultiPartParser, FormParser])
@throttle_classes([ExamThrottle])
def submit_skill_view(request, skill):
    """Mark (Listening/Reading) or AI-grade (Writing/Speaking) a skill and apply the progression rule."""
    if skill not in SKILLS:
        return Response({'error': 'Unknown skill.'}, status=status.HTTP_404_NOT_FOUND)
    try:
        if skill in AUTO_SKILLS:
            answers = request.data.get('answers') if isinstance(request.data, dict) else None
            result = submit_auto_skill(request.user, skill, answers)
        elif skill == 'writing':
            answers = request.data.get('answers') if isinstance(request.data, dict) else None
            result = submit_writing(request.user, answers)
        else:
            attempt = open_attempt(request.user)
            current = attempt.results.filter(skill='speaking').order_by('-number').first() if attempt else None
            if current is None or current.status != SkillResult.IN_PROGRESS:
                raise LevelError('Start this skill first.', 404)
            result = submit_speaking(request.user, _save_recordings(request, current))
    except LevelError as exc:
        return _error(exc)

    if result.status == SkillResult.EXPIRED:
        return Response({'error': 'Time is up. This submission expired and counts as not passed.', 'result': result_json(result)},
                        status=status.HTTP_410_GONE)
    if skill in AI_SKILLS:
        return _graded_response(request, skill, result)
    return Response(result_json(result))


@api_view(['POST'])
@throttle_classes([ExamThrottle])
def regrade_skill_view(request, skill):
    """Retry AI grading of a stored Writing/Speaking submission that could not be graded earlier."""
    if skill not in AI_SKILLS:
        return Response({'error': 'Only Writing and Speaking are graded by AI.'}, status=status.HTTP_400_BAD_REQUEST)
    try:
        attempt = open_attempt(request.user)
        current = attempt.results.filter(skill=skill).order_by('-number').first() if attempt else None
        if current is None:
            raise LevelError('Nothing to grade.', 404)
        return _graded_response(request, skill, current)
    except LevelError as exc:
        return _error(exc)


@api_view(['GET'])
def result_detail(request, result_id):
    """One of the learner's own skill results with its full feedback."""
    result = get_object_or_404(SkillResult.objects.select_related('attempt'), pk=result_id, attempt__user=request.user)
    return Response(result_json(result))


def _file_response(path, request):
    content_type = mimetypes.guess_type(str(path))[0] or mock_exam.CONTENT_TYPES.get(path.suffix.lower(), 'application/octet-stream')
    response = FileResponse(open(path, 'rb'), content_type=content_type)
    response['Cache-Control'] = 'private, max-age=3600'
    return response


@api_view(['GET'])
def mock_audio(request, part):
    """A Listening recording, available only while the learner is sitting the Listening paper."""
    attempt = open_attempt(request.user)
    sitting = attempt and attempt.results.filter(skill='listening', status=SkillResult.IN_PROGRESS).exists()
    if not sitting:
        return Response({'error': 'Start the Listening paper first.'}, status=status.HTTP_403_FORBIDDEN)
    valid = {p['audio'] for p in mock_exam.exam()['listening']['parts']}
    path = mock_exam.audio_file(part) if part in valid else None
    if path is None:
        raise Http404
    return _file_response(path, request)


@api_view(['GET'])
@permission_classes([AllowAny])  # question pictures carry no answers, and <img> tags cannot send the JWT
def mock_image(request, name):
    path = mock_exam.image_file(name)
    if path is None:
        raise Http404
    return _file_response(path, request)
