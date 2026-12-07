"""Data for the Unfold admin dashboard (templates/admin/index.html)."""
import json
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db.models import Avg, Count
from django.db.models.functions import TruncDate
from django.urls import reverse
from django.utils import timezone

from ai_engine.models import GeminiAPIKey
from ai_engine.services import _key_candidates, is_configured
from evaluations.models import WritingEvaluation
from speaking.models import SpeakingSession

CHART_DAYS = 14


def _daily_counts(queryset, start):
    rows = (
        queryset.filter(created_at__date__gte=start)
        .annotate(day=TruncDate('created_at'))
        .values('day')
        .annotate(n=Count('id'))
    )
    return {row['day']: row['n'] for row in rows}


def dashboard_callback(request, context):
    User = get_user_model()
    today = timezone.localdate()
    week_ago = today - timedelta(days=7)
    start = today - timedelta(days=CHART_DAYS - 1)
    days = [start + timedelta(days=i) for i in range(CHART_DAYS)]

    learners = User.objects.filter(is_staff=False)
    speaking_avg = SpeakingSession.objects.aggregate(v=Avg('score'))['v']
    writing_avg = WritingEvaluation.objects.aggregate(v=Avg('overall_score'))['v']

    speaking_daily = _daily_counts(SpeakingSession.objects, start)
    writing_daily = _daily_counts(WritingEvaluation.objects, start)

    levels = dict(learners.values_list('cefr_level').annotate(n=Count('id')))
    total_learners = learners.count()

    # --- Gemini keys ---------------------------------------------------------
    keys = list(GeminiAPIKey.objects.filter(is_enabled=True))
    usable = len(_key_candidates())
    tokens_today = sum(k.tokens_used_today() for k in keys)
    if not is_configured():
        ai_value, ai_alert = 'Kalit yo\'q', 'no_key'
    elif usable == 0:
        ai_value, ai_alert = 'Limit tugagan', 'exhausted'
    else:
        ai_value, ai_alert = f'{usable} ta kalit faol', None
    ai_kpi = {
        'title': 'Gemini AI',
        'value': ai_value,
        'footer': f"Bugun {tokens_today:,} token ishlatildi".replace(',', ' '),
        'href': reverse('admin:ai_engine_geminiapikey_changelist'),
    }

    context.update({
        'ai_alert': ai_alert,
        'ai_keys_url': reverse('admin:ai_engine_geminiapikey_changelist'),
        'ai_add_key_url': reverse('admin:ai_engine_geminiapikey_add'),
        'kpis': [
            {
                'title': 'Learners',
                'value': total_learners,
                'footer': f"+{learners.filter(date_joined__date__gte=week_ago).count()} in the last 7 days",
                'href': reverse('admin:accounts_user_changelist'),
            },
            {
                'title': 'Speaking sessions',
                'value': SpeakingSession.objects.count(),
                'footer': f"Average score {round(speaking_avg) if speaking_avg is not None else '—'}",
                'href': reverse('admin:speaking_speakingsession_changelist'),
            },
            {
                'title': 'Writing evaluations',
                'value': WritingEvaluation.objects.count(),
                'footer': f"Average score {round(writing_avg) if writing_avg is not None else '—'}",
                'href': reverse('admin:evaluations_writingevaluation_changelist'),
            },
            ai_kpi,
        ],
        'activity_chart': json.dumps({
            'labels': [d.strftime('%b %d') for d in days],
            'datasets': [
                {
                    'label': 'Speaking',
                    'data': [speaking_daily.get(d, 0) for d in days],
                    'backgroundColor': 'var(--color-primary-600)',
                },
                {
                    'label': 'Writing',
                    'data': [writing_daily.get(d, 0) for d in days],
                    'backgroundColor': 'var(--color-primary-300)',
                },
            ],
        }),
        'levels': [
            {
                'level': code,
                # A string, so the badge still shows for zero learners
                'count': f"{levels.get(code, 0)} learners",
                'percent': round(levels.get(code, 0) * 100 / total_learners) if total_learners else 0,
            }
            for code, _ in User.CEFR_CHOICES
        ],
        'recent_users': learners.order_by('-date_joined')[:6],
        'recent_evaluations': WritingEvaluation.objects.select_related('user')[:6],
    })
    return context
