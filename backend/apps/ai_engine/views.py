"""AI Engine Views - Gemini AI endpoints (same contract as the Node.js server)."""

from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .services import CEFR_LEVELS, MAX_ESSAY, MAX_USER_TEXT, AIServiceError, GeminiService
from .throttles import AI_THROTTLES

gemini_service = GeminiService()


def _error(message, code):
    return Response({'error': message}, status=code)


def ai_failure(exc: AIServiceError):
    """503 when Gemini is overloaded or out of quota (client may retry), 502 otherwise."""
    if exc.quota:
        return Response(
            {'error': 'AI request limit reached, please try again in a minute', 'isDemo': True},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    if exc.busy:
        return Response(
            {'error': 'AI model is busy, please try again', 'isDemo': True},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return Response({'error': 'AI request failed', 'isDemo': True}, status=status.HTTP_502_BAD_GATEWAY)


def parse_speaking_request(data):
    """Return (args, None) or (None, error Response)."""
    user_text = data.get('userText')
    topic = data.get('topic')
    level = data.get('level')
    if not isinstance(user_text, str) or not user_text.strip() or not isinstance(topic, str) or not topic.strip():
        return None, _error('Missing required fields: userText, topic, level', status.HTTP_400_BAD_REQUEST)
    if level not in CEFR_LEVELS:
        return None, _error(f"level must be one of {', '.join(CEFR_LEVELS)}", status.HTTP_400_BAD_REQUEST)
    if len(user_text) > MAX_USER_TEXT:
        return None, _error(
            f'userText must be at most {MAX_USER_TEXT} characters', status.HTTP_413_REQUEST_ENTITY_TOO_LARGE
        )
    return (user_text, topic, level, data.get('history', [])), None


def parse_writing_request(data):
    """Return (essay, None) or (None, error Response)."""
    essay = data.get('essay')
    if not isinstance(essay, str) or not essay.strip():
        return None, _error('Missing required field: essay', status.HTTP_400_BAD_REQUEST)
    if len(essay) > MAX_ESSAY:
        return None, _error(f'essay must be at most {MAX_ESSAY} characters', status.HTTP_413_REQUEST_ENTITY_TOO_LARGE)
    return essay, None


@api_view(['GET'])
@permission_classes([AllowAny])
def health_check(request):
    """Check AI service health and Gemini configuration."""
    return Response({
        'status': 'ok',
        'geminiConfigured': gemini_service.is_configured(),
    })


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes(AI_THROTTLES)
def speaking(request):
    """Speaking tutor endpoint: {userText, topic, level, history} -> {reply, feedback, isDemo}."""
    args, error = parse_speaking_request(request.data)
    if error:
        return error
    try:
        return Response(gemini_service.generate_speaking_response(*args))
    except AIServiceError as exc:
        return ai_failure(exc)


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes(AI_THROTTLES)
def writing(request):
    """Writing evaluation endpoint: {essay} -> {feedback, isDemo}."""
    essay, error = parse_writing_request(request.data)
    if error:
        return error
    try:
        return Response(gemini_service.generate_writing_feedback(essay))
    except AIServiceError as exc:
        return ai_failure(exc)


MAX_LESSON_RULES = 2500


def _clip(value, limit):
    return value.strip()[:limit] if isinstance(value, str) else ''


def parse_grammar_request(data, user):
    """Return (kwargs, None) or (None, error Response)."""
    mode = data.get('mode')
    if mode not in GeminiService.GRAMMAR_MODES:
        return None, _error(f"mode must be one of {', '.join(GeminiService.GRAMMAR_MODES)}", status.HTTP_400_BAD_REQUEST)
    lesson = data.get('lesson') if isinstance(data.get('lesson'), dict) else {}
    title = _clip(lesson.get('title'), 120)
    if not title:
        return None, _error('Missing required field: lesson.title', status.HTTP_400_BAD_REQUEST)
    question = data.get('question', '')
    if not isinstance(question, str) or (mode == 'ask' and not question.strip()):
        return None, _error('Missing required field: question', status.HTTP_400_BAD_REQUEST)
    if len(question) > MAX_USER_TEXT:
        return None, _error(f'question must be at most {MAX_USER_TEXT} characters', status.HTTP_413_REQUEST_ENTITY_TOO_LARGE)
    exercise = data.get('exercise') if isinstance(data.get('exercise'), dict) else None
    if mode == 'why' and not exercise:
        return None, _error('Missing required field: exercise', status.HTTP_400_BAD_REQUEST)
    # A signed-in learner is taught at their profile level; anyone else says which level they are
    level = getattr(user, 'cefr_level', None) if getattr(user, 'is_authenticated', False) else data.get('level')
    if level not in CEFR_LEVELS:
        level = lesson.get('level') if lesson.get('level') in CEFR_LEVELS else 'B1'
    lesson_level = lesson.get('level') if lesson.get('level') in CEFR_LEVELS else level
    return {
        'mode': mode,
        'level': level,
        'lesson': {'title': title, 'level': lesson_level, 'rules': _clip(lesson.get('rules'), MAX_LESSON_RULES) or '-'},
        'question': question.strip(),
        'history': data.get('history', []),
        'exercise': {k: _clip(exercise.get(k), 600 if k == 'explanation' else 400) for k in ('prompt', 'studentAnswer', 'correctAnswer', 'explanation')} if exercise else None,
    }, None


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes(AI_THROTTLES)
def grammar_tutor(request):
    """Grammar Academy tutor: {mode, lesson, question, history, exercise?} -> {reply, isDemo}."""
    if not isinstance(request.data, dict):
        return _error('Expected a JSON object', status.HTTP_400_BAD_REQUEST)
    kwargs, error = parse_grammar_request(request.data, request.user)
    if error:
        return error
    try:
        return Response(gemini_service.generate_grammar_reply(**kwargs))
    except AIServiceError as exc:
        return ai_failure(exc)
