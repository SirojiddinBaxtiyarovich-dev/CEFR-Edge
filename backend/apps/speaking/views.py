"""Speaking views - AI-powered speaking tutor."""
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from ai_engine.throttles import AI_THROTTLES
from ai_engine.services import AIServiceError, GeminiService
from ai_engine.views import ai_failure, parse_speaking_request
from .mock_bank import build_exam
from .models import MockExam, SpeakingSession

gemini = GeminiService()


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes(AI_THROTTLES)
def submit_speaking(request):
    """Submit speaking practice and get AI feedback.

    Anyone can practice; the session is stored only for logged-in users.
    """
    args, error = parse_speaking_request(request.data)
    if error:
        return error
    user_text, topic, level, history = args

    try:
        result = gemini.generate_speaking_response(
            user_text, topic, level, history,
            persona=request.data.get('persona') if isinstance(request.data.get('persona'), str) else 'tutor',
            explain_uz=request.data.get('explainUz') is True,
        )
    except AIServiceError as exc:
        return ai_failure(exc)

    if request.user.is_authenticated:
        SpeakingSession.objects.create(
            user=request.user,
            topic=topic[:100],
            level=level,
            score=result['feedback']['scoreOutOf100'],
            word_count=len(user_text.split()),
        )

    return Response(result)


# --- Speaking mock exam -------------------------------------------------------

MOCK_MAX_ANSWERS = 12
MOCK_MAX_TRANSCRIPT = 4000
MOCK_MAX_TOTAL = 16000


class MockExamThrottle(ScopedRateThrottle):
    scope_attr = 'throttle_scope'


@api_view(['GET'])
@permission_classes([AllowAny])
def mock_questions(request):
    """A new random exam (no AI call): Part 1 questions, a cue card, Part 3 questions."""
    return Response(build_exam())


def parse_mock_answers(data):
    """Return (answers, None) or (None, error Response)."""
    answers = data.get('answers') if isinstance(data, dict) else None
    if not isinstance(answers, list) or not 1 <= len(answers) <= MOCK_MAX_ANSWERS:
        return None, Response({'error': f'answers must be a list of 1-{MOCK_MAX_ANSWERS} items'}, status=status.HTTP_400_BAD_REQUEST)
    clean, total = [], 0
    for a in answers:
        if not isinstance(a, dict) or a.get('part') not in (1, 2, 3):
            return None, Response({'error': 'each answer needs part (1-3), question and transcript'}, status=status.HTTP_400_BAD_REQUEST)
        question, transcript = a.get('question'), a.get('transcript', '')
        if not isinstance(question, str) or not question.strip() or not isinstance(transcript, str):
            return None, Response({'error': 'each answer needs part (1-3), question and transcript'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            duration = max(0, min(300, int(a.get('durationSec', 0))))
        except (TypeError, ValueError):
            duration = 0
        transcript = transcript[:MOCK_MAX_TRANSCRIPT]
        total += len(transcript)
        clean.append({'part': a['part'], 'question': question[:300], 'transcript': transcript, 'durationSec': duration})
    if total > MOCK_MAX_TOTAL:
        return None, Response({'error': 'answers are too long'}, status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE)
    if not any(a['transcript'].strip() for a in clean):
        return None, Response({'error': 'Please answer at least one question'}, status=status.HTTP_400_BAD_REQUEST)
    return clean, None


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([MockExamThrottle])
def mock_evaluate(request):
    """Score a finished mock exam. Saved to history for logged-in users."""
    answers, error = parse_mock_answers(request.data)
    if error:
        return error
    try:
        report = gemini.evaluate_mock_exam(answers)
    except AIServiceError as exc:
        return ai_failure(exc)

    if request.user.is_authenticated:
        c = report['criteria']
        exam = MockExam.objects.create(
            user=request.user,
            band=report['band'],
            cefr_level=report['cefrLevel'],
            fluency=c['fluency']['band'],
            lexical=c['lexical']['band'],
            grammar=c['grammar']['band'],
            pronunciation=c['pronunciation']['band'],
            answers=answers,
            report=report,
            word_count=sum(len(a['transcript'].split()) for a in answers),
        )
        report = {**report, 'id': exam.pk}
    return Response(report)


mock_evaluate.cls.throttle_scope = 'mock_exam'


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def mock_history(request):
    """The user's last mock exams (newest first) for the progress chart."""
    exams = request.user.mock_exams.all()[:20]
    return Response([
        {'id': e.pk, 'band': float(e.band), 'cefrLevel': e.cefr_level, 'createdAt': e.created_at.isoformat()}
        for e in exams
    ])
