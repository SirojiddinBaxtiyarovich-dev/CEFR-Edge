"""Grammar Academy API.

Progress needs an account. Exercises and answer checking also work without one, for demo
learners, who keep their progress in the browser; the server still does all the marking.
"""
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .services import (
    GrammarError, check_practice, lesson_exercises, lesson_json, open_lesson, progress_json, record_assessment,
)
from .throttles import ASSESSMENT_THROTTLES, CHECK_THROTTLES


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


@api_view(['GET'])
@permission_classes([AllowAny])
@throttle_classes(CHECK_THROTTLES)
def exercises_view(request, lesson_id):
    """The lesson's practice and assessment questions, without their answers."""
    try:
        return Response(lesson_exercises(lesson_id))
    except GrammarError as exc:
        return _error(exc)


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes(CHECK_THROTTLES)
def check_view(request, lesson_id):
    """Mark one practice answer: {"exerciseId", "response", "first"} → {"verdict", "lesson"?}."""
    body = _body(request)
    try:
        return Response(check_practice(request.user, lesson_id, body.get('exerciseId'), body.get('response'), body.get('first')))
    except GrammarError as exc:
        return _error(exc)


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes(ASSESSMENT_THROTTLES)
def assessment_view(request, lesson_id):
    """Mark the final assessment: {"answers": {questionId: response}} → score (saved when signed in)."""
    try:
        return Response(record_assessment(request.user, lesson_id, _body(request).get('answers')))
    except GrammarError as exc:
        return _error(exc)
