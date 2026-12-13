"""Vocabulary views - progress tracking (requires a logged-in user)."""
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ai_engine.services import CEFR_LEVELS
from .models import VocabularyProgress
from .serializers import VocabularyProgressSerializer

MAX_WORDS_LEARNED = 100_000


@api_view(['GET'])
def progress(request, level):
    """Get vocabulary progress for a specific CEFR level."""
    if level not in CEFR_LEVELS:
        return Response({'error': f"level must be one of {', '.join(CEFR_LEVELS)}"}, status=status.HTTP_400_BAD_REQUEST)
    progress_obj, _ = VocabularyProgress.objects.get_or_create(user=request.user, level=level)
    return Response(VocabularyProgressSerializer(progress_obj).data)


@api_view(['POST'])
def update_progress(request):
    """Update vocabulary progress. words_learned only ever increases."""
    level = request.data.get('level', 'A1')
    if level not in CEFR_LEVELS:
        return Response({'error': f"level must be one of {', '.join(CEFR_LEVELS)}"}, status=status.HTTP_400_BAD_REQUEST)
    try:
        words_learned = int(request.data.get('words_learned', 0))
    except (TypeError, ValueError):
        return Response({'error': 'words_learned must be an integer'}, status=status.HTTP_400_BAD_REQUEST)
    if not 0 <= words_learned <= MAX_WORDS_LEARNED:
        return Response({'error': f'words_learned must be between 0 and {MAX_WORDS_LEARNED}'}, status=status.HTTP_400_BAD_REQUEST)

    progress_obj, _ = VocabularyProgress.objects.get_or_create(user=request.user, level=level)
    progress_obj.words_learned = max(progress_obj.words_learned, words_learned)
    progress_obj.save()  # last_practiced is auto_now
    return Response(VocabularyProgressSerializer(progress_obj).data)
