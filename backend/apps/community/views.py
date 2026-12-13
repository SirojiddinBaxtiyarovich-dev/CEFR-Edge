"""Gamification, leaderboard and Telegram linking."""
import os
from collections import defaultdict
from datetime import datetime, time, timedelta

from django.db.models import Avg
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from evaluations.models import WritingEvaluation
from speaking.models import MockExam, SpeakingSession
from . import progress
from .models import TelegramChat, TelegramLinkCode

def _bad(msg, code=status.HTTP_400_BAD_REQUEST):
    return Response({'error': msg}, status=code)


# --- Gamification -------------------------------------------------------------

@api_view(['GET'])
def my_progress(request):
    """XP, level, streak and badges for the logged-in learner."""
    return Response(progress.user_progress(request.user))


@api_view(['GET'])
def global_leaderboard(request):
    """This week's top learners on the whole platform."""
    return Response(progress.leaderboard(me=request.user))


# --- Telegram -------------------------------------------------------------------

def bot_username():
    return os.environ.get('TELEGRAM_BOT_USERNAME', '').lstrip('@')


@api_view(['GET', 'POST', 'DELETE'])
def telegram_link(request):
    """GET: link status. POST: a fresh deep link to connect the bot. DELETE: disconnect."""
    user = request.user
    chat = TelegramChat.objects.filter(user=user).first()
    if request.method == 'DELETE':
        if chat:
            chat.user = None
            chat.save(update_fields=['user'])
        return Response(status=status.HTTP_204_NO_CONTENT)

    data = {
        'botConfigured': bool(os.environ.get('TELEGRAM_BOT_TOKEN') and bot_username()),
        'botUsername': bot_username() or None,
        'linked': bool(chat),
        'telegramName': (chat.first_name or chat.tg_username) if chat else None,
        'reminders': chat.reminders if chat else None,
    }
    if request.method == 'POST':
        if not data['botConfigured']:
            return _bad('The Telegram bot is not configured yet', status.HTTP_503_SERVICE_UNAVAILABLE)
        code = TelegramLinkCode.issue(user)
        data['link'] = f'https://t.me/{bot_username()}?start={code.code}'
    return Response(data)


@api_view(['PATCH'])
def telegram_settings(request):
    chat = TelegramChat.objects.filter(user=request.user).first()
    if not chat:
        return _bad('Telegram is not connected', status.HTTP_404_NOT_FOUND)
    if isinstance(request.data.get('reminders'), bool):
        chat.reminders = request.data['reminders']
        chat.save(update_fields=['reminders'])
    return Response({'reminders': chat.reminders})



# --- Progress history (Learning Progress page) -----------------------------------

@api_view(['GET'])
def my_history(request):
    """Real charts for the progress page: 12-week heatmap, weekly score trends, exam bands."""
    user = request.user
    today = timezone.localdate()
    since_day = today - timedelta(days=83)
    since = timezone.make_aware(datetime.combine(since_day, time.min))

    per_day = defaultdict(int)
    weeks = defaultdict(lambda: {'speaking': [], 'writing': [], 'sessions': 0})
    this_monday = today - timedelta(days=today.weekday())

    def add(created, kind, score):
        d = timezone.localtime(created).date()
        per_day[d] += 1
        monday = d - timedelta(days=d.weekday())
        weeks[monday]['sessions'] += 1
        if score is not None and kind in ('speaking', 'writing'):
            weeks[monday][kind].append(score)

    speaking = SpeakingSession.objects.filter(user=user, created_at__gte=since)
    writing = WritingEvaluation.objects.filter(user=user, created_at__gte=since)
    exams = MockExam.objects.filter(user=user, created_at__gte=since)
    for created, score in speaking.values_list('created_at', 'score'):
        add(created, 'speaking', score)
    for created, score in writing.values_list('created_at', 'overall_score'):
        add(created, 'writing', score)
    for created in exams.values_list('created_at', flat=True):
        add(created, 'exam', None)

    def avg(xs):
        return round(sum(xs) / len(xs)) if xs else None

    week_rows = []
    for i in range(7, -1, -1):
        monday = this_monday - timedelta(weeks=i)
        w = weeks.get(monday, {'speaking': [], 'writing': [], 'sessions': 0})
        week_rows.append({
            'weekStart': monday.isoformat(),
            'speakingAvg': avg(w['speaking']),
            'writingAvg': avg(w['writing']),
            'sessions': w['sessions'],
        })

    all_exams = MockExam.objects.filter(user=user).order_by('-created_at')[:12]
    recent = (
        [{'type': 'speaking', 'title': 'Telegram voice answer' if s.topic == 'Telegram voice' else f'Conversation — {s.topic}',
          'detail': f'{s.word_count} words', 'score': f'{s.score}', 'date': s.created_at.isoformat()}
         for s in SpeakingSession.objects.filter(user=user)[:8]]
        + [{'type': 'writing', 'title': 'Essay check', 'detail': f'CEFR {w.cefr_level}',
            'score': f'{w.overall_score}', 'date': w.created_at.isoformat()}
           for w in WritingEvaluation.objects.filter(user=user)[:8]]
        + [{'type': 'exam', 'title': 'Speaking mock exam', 'detail': f'CEFR {e.cefr_level}',
            'score': f'Band {e.band}', 'date': e.created_at.isoformat()}
           for e in all_exams[:8]]
    )
    recent.sort(key=lambda r: r['date'], reverse=True)

    return Response({
        'heatmap': [
            {'date': (since_day + timedelta(days=i)).isoformat(), 'count': per_day.get(since_day + timedelta(days=i), 0)}
            for i in range(84)
        ],
        'weeks': week_rows,
        'exams': [
            {'date': e.created_at.isoformat(), 'band': float(e.band), 'cefrLevel': e.cefr_level,
             'fluency': float(e.fluency), 'lexical': float(e.lexical), 'grammar': float(e.grammar),
             'pronunciation': float(e.pronunciation)}
            for e in reversed(list(all_exams))
        ],
        'recent': recent[:10],
        'telegramAnswers': SpeakingSession.objects.filter(user=user, topic='Telegram voice').count(),
    })


# --- Dashboard stats -------------------------------------------------------------

@api_view(['GET'])
def my_stats(request):
    """Practice stats for the logged-in user's dashboard (served at /api/v1/auth/stats/)."""
    user = request.user
    speaking = SpeakingSession.objects.filter(user=user)
    writing = WritingEvaluation.objects.filter(user=user)

    today = timezone.localdate()
    week_start = today - timedelta(days=6)
    weekly = {week_start + timedelta(days=i): 0 for i in range(7)}
    for model_qs in (speaking, writing):
        for created in model_qs.filter(created_at__date__gte=week_start).values_list('created_at', flat=True):
            weekly[timezone.localtime(created).date()] += 1

    recent = [
        {
            'id': f's{s.id}',
            'type': 'speaking',
            'title': f'Speaking practice — {s.topic}',
            'detail': f'{s.word_count} words · score {s.score}',
            'score': s.score,
            'date': s.created_at.isoformat(),
        }
        for s in speaking[:5]
    ] + [
        {
            'id': f'w{w.id}',
            'type': 'writing',
            'title': 'Writing evaluation',
            'detail': f'{len(w.essay_text.split())} words · {w.cefr_level} · score {w.overall_score}',
            'score': w.overall_score,
            'date': w.created_at.isoformat(),
        }
        for w in writing[:5]
    ]
    recent.sort(key=lambda a: a['date'], reverse=True)

    def avg(qs, field):
        value = qs.aggregate(v=Avg(field))['v']
        return round(value) if value is not None else None

    return Response({
        'speakingSessions': speaking.count(),
        'writingSubmissions': writing.count(),
        'avgSpeakingScore': avg(speaking, 'score'),
        'avgWritingScore': avg(writing, 'overall_score'),
        'activeToday': weekly[today],
        'weekly': [{'day': d.strftime('%a'), 'count': c} for d, c in weekly.items()],
        'recent': recent[:6],
    })
