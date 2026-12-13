"""Writing evaluation views - AI-powered essay evaluation."""
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from ai_engine.throttles import AI_THROTTLES
from ai_engine.services import AIServiceError, GeminiService
from ai_engine.views import ai_failure, parse_writing_request
from .models import WritingEvaluation

gemini = GeminiService()


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes(AI_THROTTLES)
def submit_writing(request):
    """Submit essay for AI evaluation: {essay} -> {feedback, isDemo}.

    Anyone can submit; the evaluation is stored only for logged-in users.
    """
    essay, error = parse_writing_request(request.data)
    if error:
        return error

    try:
        result = gemini.generate_writing_feedback(essay, explain_uz=request.data.get("explainUz") is True)
    except AIServiceError as exc:
        return ai_failure(exc)

    if request.user.is_authenticated:
        feedback = result['feedback']
        WritingEvaluation.objects.create(
            user=request.user,
            essay_text=essay,
            grammar_score=feedback['grammar']['score'],
            vocabulary_score=feedback['vocabulary']['score'],
            coherence_score=feedback['coherence']['score'],
            cefr_level=feedback['cefrLevel'],
            overall_score=feedback['overallScore'],
            suggestions=feedback['suggestions'],
        )

    return Response(result)
