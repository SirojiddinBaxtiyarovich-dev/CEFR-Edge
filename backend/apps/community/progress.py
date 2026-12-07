"""XP, levels, streaks and badges, computed from the practice the learner has saved.

Nothing extra is stored: every number comes from SpeakingSession, WritingEvaluation
and MockExam rows, so the history can never drift out of sync.
"""
import math
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from typing import Dict, Iterable, List, Optional

from django.contrib.auth import get_user_model
from django.utils import timezone

from evaluations.models import WritingEvaluation
from speaking.models import MockExam, SpeakingSession

User = get_user_model()

XP_SPEAKING = 10
XP_WRITING = 25
XP_EXAM = 60


def speaking_xp(score: int) -> int:
    return XP_SPEAKING + max(0, int(score or 0)) // 20


def writing_xp(score: int) -> int:
    return XP_WRITING + max(0, int(score or 0)) // 10


def exam_xp(band) -> int:
    return XP_EXAM + int(float(band or 0) * 5)


def level_for(xp: int) -> Dict[str, int]:
    """Level n needs 50·(n-1)² XP: 0, 50, 200, 450, 800 …"""
    level = int(math.sqrt(max(0, xp) / 50)) + 1
    start = 50 * (level - 1) ** 2
    end = 50 * level ** 2
    return {'level': level, 'levelStartXp': start, 'nextLevelXp': end}


def _events(user_ids: Optional[Iterable[int]] = None, since=None):
    """Yield (user_id, created_at, kind, xp) for every saved practice."""
    def scoped(qs):
        if user_ids is not None:
            qs = qs.filter(user_id__in=list(user_ids))
        if since is not None:
            qs = qs.filter(created_at__gte=since)
        return qs

    for uid, created, score in scoped(SpeakingSession.objects.all()).values_list('user_id', 'created_at', 'score'):
        yield uid, created, 'speaking', speaking_xp(score)
    for uid, created, score in scoped(WritingEvaluation.objects.all()).values_list('user_id', 'created_at', 'overall_score'):
        yield uid, created, 'writing', writing_xp(score)
    for uid, created, band in scoped(MockExam.objects.all()).values_list('user_id', 'created_at', 'band'):
        yield uid, created, 'exam', exam_xp(band)


def week_start(today: Optional[date] = None):
    today = today or timezone.localdate()
    monday = today - timedelta(days=today.weekday())
    return timezone.make_aware(datetime.combine(monday, time.min))


def streak_from_days(days: set, today: date) -> Dict[str, int]:
    """Current streak counts back from today (or yesterday, so it isn't lost before practising today)."""
    start = today if today in days else today - timedelta(days=1)
    current = 0
    d = start
    while d in days:
        current += 1
        d -= timedelta(days=1)
    best = run = 0
    prev = None
    for d in sorted(days):
        run = run + 1 if prev and d - prev == timedelta(days=1) else 1
        best = max(best, run)
        prev = d
    return {'current': current, 'best': best, 'practisedToday': today in days}


BADGES = [
    # id, emoji, title, description, test(stats)
    ('first_step', '🌱', 'First step', 'Finish your first practice', lambda s: s['total'] >= 1),
    ('streak_3', '🔥', 'On fire', 'Practise 3 days in a row', lambda s: s['bestStreak'] >= 3),
    ('streak_7', '⚡', 'Unstoppable', 'Practise 7 days in a row', lambda s: s['bestStreak'] >= 7),
    ('streak_30', '👑', 'Habit master', 'Practise 30 days in a row', lambda s: s['bestStreak'] >= 30),
    ('talker', '🎙️', 'Chatterbox', '50 speaking conversations', lambda s: s['speaking'] >= 50),
    ('writer', '✍️', 'Writer', '10 essays checked', lambda s: s['writing'] >= 10),
    ('examinee', '🎓', 'Exam ready', 'Take your first mock exam', lambda s: s['exam'] >= 1),
    ('band6', '🥈', 'Band 6', 'Score 6.0+ in a mock exam', lambda s: s['bestBand'] >= 6),
    ('band7', '🥇', 'Band 7', 'Score 7.0+ in a mock exam', lambda s: s['bestBand'] >= 7),
    ('level5', '🚀', 'Level 5', 'Reach level 5', lambda s: s['level'] >= 5),
]


def user_progress(user) -> Dict:
    today = timezone.localdate()
    since_week = week_start(today)
    totals = defaultdict(int)
    xp = week_xp = 0
    days = set()
    for _, created, kind, gained in _events([user.pk]):
        totals[kind] += 1
        xp += gained
        if created >= since_week:
            week_xp += gained
        days.add(timezone.localtime(created).date())

    streak = streak_from_days(days, today)
    best_band = max((float(b) for b in MockExam.objects.filter(user=user).values_list('band', flat=True)), default=0)
    lvl = level_for(xp)
    stats = {
        'total': sum(totals.values()),
        'speaking': totals['speaking'],
        'writing': totals['writing'],
        'exam': totals['exam'],
        'bestStreak': streak['best'],
        'bestBand': best_band,
        'level': lvl['level'],
    }
    badges = [
        {'id': bid, 'emoji': emoji, 'title': title, 'description': desc, 'earned': bool(test(stats))}
        for bid, emoji, title, desc, test in BADGES
    ]
    last7 = [today - timedelta(days=i) for i in range(6, -1, -1)]
    return {
        'xp': xp,
        'weekXp': week_xp,
        **lvl,
        'streak': streak['current'],
        'bestStreak': streak['best'],
        'practisedToday': streak['practisedToday'],
        'calendar': [{'date': d.isoformat(), 'active': d in days} for d in last7],
        'counts': {'speaking': totals['speaking'], 'writing': totals['writing'], 'exam': totals['exam']},
        'bestBand': best_band or None,
        'badges': badges,
    }


def weekly_xp(user_ids: Optional[Iterable[int]] = None) -> Dict[int, int]:
    out: Dict[int, int] = defaultdict(int)
    for uid, _, _, gained in _events(user_ids, since=week_start()):
        out[uid] += gained
    return out


def leaderboard(user_ids: Optional[Iterable[int]] = None, me=None, limit: int = 20) -> Dict:
    """Weekly XP ranking. Names are shortened (first name + initial) for privacy."""
    scores = weekly_xp(user_ids)
    ranked = sorted(((xp, uid) for uid, xp in scores.items() if xp > 0), reverse=True)
    users = {u.pk: u for u in User.objects.filter(pk__in=[uid for _, uid in ranked[:limit]] + ([me.pk] if me else []))}

    def row(rank, uid, xp):
        u = users.get(uid) or User.objects.get(pk=uid)
        return {'rank': rank, 'name': display_name(u), 'xp': xp, 'level': u.cefr_level, 'isMe': bool(me and uid == me.pk)}

    top = [row(i + 1, uid, xp) for i, (xp, uid) in enumerate(ranked[:limit])]
    my_row = None
    if me:
        position = next((i + 1 for i, (_, uid) in enumerate(ranked) if uid == me.pk), None)
        my_row = row(position, me.pk, scores.get(me.pk, 0)) if position else {
            'rank': None, 'name': display_name(me), 'xp': 0, 'level': me.cefr_level, 'isMe': True,
        }
    return {'weekStart': week_start().date().isoformat(), 'top': top, 'me': my_row, 'players': len(ranked)}


def display_name(u) -> str:
    first = (u.first_name or u.username).strip()
    last = (u.last_name or '').strip()
    return f'{first} {last[0]}.' if last else first


def activity_days(user, days: int = 7) -> List[bool]:
    today = timezone.localdate()
    since = timezone.now() - timedelta(days=days + 1)
    active = {timezone.localtime(c).date() for _, c, _, _ in _events([user.pk], since=since)}
    return [today - timedelta(days=i) in active for i in range(days - 1, -1, -1)]
