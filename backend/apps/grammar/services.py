"""Grammar Academy progress rules. Views stay thin; every change goes through here."""
import re
from typing import Any, Dict, Optional

from django.db import transaction
from django.utils import timezone

from .models import PASS_MARK, GrammarActivity, LessonProgress

# Lesson ids carry their level: "a1-to-be", "b2-reported-speech". The level is read from
# the id, never taken from the request, so a row can't claim the wrong level.
LESSON_ID = re.compile(r'^(a1|a2|b1|b2|c1|c2)-[a-z0-9]+(?:-[a-z0-9]+)*$')
SECTION = re.compile(r'^[a-z][a-z0-9-]{0,31}$')
MAX_ASSESSMENT_ITEMS = 50
HISTORY_SIZE = 40


class GrammarError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.message = message
        self.status = status


def level_of(lesson_id: str) -> str:
    if not isinstance(lesson_id, str) or len(lesson_id) > 64 or not LESSON_ID.match(lesson_id):
        raise GrammarError('Unknown lesson id.', 404)
    return lesson_id[:2].upper()


def _get_or_start(user, lesson_id: str) -> LessonProgress:
    level = level_of(lesson_id)
    row, created = LessonProgress.objects.select_for_update().get_or_create(
        user=user, lesson_id=lesson_id, defaults={'level': level}
    )
    if created:
        GrammarActivity.objects.create(user=user, lesson_id=lesson_id, level=level, kind=GrammarActivity.Kind.STARTED)
    return row


@transaction.atomic
def open_lesson(user, lesson_id: str, section: Any = None) -> LessonProgress:
    row = _get_or_start(user, lesson_id)
    row.last_opened_at = timezone.now()
    if isinstance(section, str) and SECTION.match(section):
        row.last_section = section
    row.save(update_fields=['last_opened_at', 'last_section'])
    return row


@transaction.atomic
def record_practice(user, lesson_id: str, correct: Any) -> LessonProgress:
    """One answered practice exercise (first try only, the client decides what a try is)."""
    if not isinstance(correct, bool):
        raise GrammarError('"correct" must be true or false.')
    row = _get_or_start(user, lesson_id)
    row.practice_total += 1
    row.practice_correct += int(correct)
    row.last_opened_at = timezone.now()
    row.save(update_fields=['practice_total', 'practice_correct', 'last_opened_at'])

    # History keeps one practice line per lesson per day instead of one per click
    today = timezone.localdate()
    day = (GrammarActivity.objects.select_for_update()
           .filter(user=user, lesson_id=lesson_id, kind=GrammarActivity.Kind.PRACTICE, created_at__date=today)
           .first())
    if day is None:
        day = GrammarActivity(user=user, lesson_id=lesson_id, level=row.level, kind=GrammarActivity.Kind.PRACTICE)
    day.total += 1
    day.correct += int(correct)
    day.score = round(100 * day.correct / day.total)
    day.save()
    return row


def _count(value: Any, name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise GrammarError(f'"{name}" must be a whole number.')
    return value


@transaction.atomic
def record_assessment(user, lesson_id: str, correct: Any, total: Any) -> Dict[str, Any]:
    correct = _count(correct, 'correct')
    total = _count(total, 'total')
    if not 1 <= total <= MAX_ASSESSMENT_ITEMS or not 0 <= correct <= total:
        raise GrammarError('Invalid assessment result.')
    row = _get_or_start(user, lesson_id)
    score = round(100 * correct / total)
    passed = score >= PASS_MARK
    now = timezone.now()
    newly_completed = passed and row.status != LessonProgress.Status.COMPLETED

    row.assessment_attempts += 1
    row.last_score = score
    row.best_score = score if row.best_score is None else max(row.best_score, score)
    row.last_opened_at = now
    if newly_completed:
        row.status = LessonProgress.Status.COMPLETED
        row.completed_at = now
    row.save()
    GrammarActivity.objects.create(
        user=user, lesson_id=lesson_id, level=row.level, kind=GrammarActivity.Kind.ASSESSMENT,
        correct=correct, total=total, score=score, passed=passed,
    )
    return {'score': score, 'passed': passed, 'newlyCompleted': newly_completed, 'lesson': lesson_json(row)}


def _iso(dt) -> Optional[str]:
    return dt.isoformat() if dt else None


def lesson_json(row: LessonProgress) -> Dict[str, Any]:
    return {
        'lessonId': row.lesson_id,
        'level': row.level,
        'status': row.status,
        'practiceCorrect': row.practice_correct,
        'practiceTotal': row.practice_total,
        'bestScore': row.best_score,
        'lastScore': row.last_score,
        'attempts': row.assessment_attempts,
        'lastSection': row.last_section,
        'startedAt': _iso(row.started_at),
        'lastOpenedAt': _iso(row.last_opened_at),
        'completedAt': _iso(row.completed_at),
    }


def activity_json(a: GrammarActivity) -> Dict[str, Any]:
    return {
        'id': a.pk,
        'lessonId': a.lesson_id,
        'level': a.level,
        'kind': a.kind,
        'correct': a.correct,
        'total': a.total,
        'score': a.score,
        'passed': a.passed,
        'at': _iso(a.created_at),
    }


def progress_json(user) -> Dict[str, Any]:
    lessons = list(LessonProgress.objects.filter(user=user))
    history = GrammarActivity.objects.filter(user=user)[:HISTORY_SIZE]
    return {
        'passMark': PASS_MARK,
        'lessons': [lesson_json(r) for r in lessons],
        'history': [activity_json(a) for a in history],
    }
