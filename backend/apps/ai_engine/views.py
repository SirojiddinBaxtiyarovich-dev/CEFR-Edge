"""AI Engine Views - Gemini AI endpoints (same contract as the Node.js server)."""

from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .services import CEFR_LEVELS, MAX_ESSAY, MAX_USER_TEXT, AIServiceError, GeminiService

gemini_service = GeminiService()


def _error(message, code):
    return Response({'error': message}, status=code)


def ai_failure(exc: AIServiceError):
    """503 when Gemini is overloaded or out of quota (client may retry), 502 otherwise."""
    if exc.quota:
        return Response(
            {'error': 'AI daily limit reached, please try again later', 'isDemo': True},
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
def writing(request):
    """Writing evaluation endpoint: {essay} -> {feedback, isDemo}."""
    essay, error = parse_writing_request(request.data)
    if error:
        return error
    try:
        return Response(gemini_service.generate_writing_feedback(essay))
    except AIServiceError as exc:
        return ai_failure(exc)
