"""Grammar Academy progress API (login required; demo learners keep progress in the browser)."""
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .services import GrammarError, lesson_json, open_lesson, progress_json, record_assessment, record_practice


def _error(exc: GrammarError):
    return Response({'error': exc.message}, status=exc.status)


def _body(request) -> dict:
    return request.data if isinstance(request.data, dict) else {}


@api_view(['GET'])
def my_progress(request):
    """Every lesson the learner has opened, plus the recent learning history."""
    return Response(progress_json(request.user))


@api_view(['POST'])
def open_view(request, lesson_id):
    try:
        row = open_lesson(request.user, lesson_id, _body(request).get('section'))
    except GrammarError as exc:
        return _error(exc)
    return Response(lesson_json(row))


@api_view(['POST'])
def practice_view(request, lesson_id):
    try:
        row = record_practice(request.user, lesson_id, _body(request).get('correct'))
    except GrammarError as exc:
        return _error(exc)
    return Response(lesson_json(row))


@api_view(['POST'])
def assessment_view(request, lesson_id):
    body = _body(request)
    try:
        result = record_assessment(request.user, lesson_id, body.get('correct'), body.get('total'))
    except GrammarError as exc:
        return _error(exc)
    return Response(result)
