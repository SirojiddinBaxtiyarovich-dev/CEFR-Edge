"""Grammar Academy rules. Views stay thin; every check and every change goes through here.

The server marks every answer: the browser only ever sees exercises without their answers
(public_exercise), a practice verdict after the learner checks, and an assessment score.
"""
import random
import re
from collections import OrderedDict
from typing import Any, Dict, List, Optional

from django.db import transaction
from django.utils import timezone

from .checker import EXERCISE_LABELS, evaluate, public_exercise
from .models import PASS_MARK, GrammarActivity, GrammarExercise, LessonProgress

# Lesson ids carry their level: "a1-to-be", "b2-reported-speech". The level is read from
# the id, never taken from the request, so a row can't claim the wrong level.
LESSON_ID = re.compile(r'^(a1|a2|b1|b2|c1|c2)-[a-z0-9]+(?:-[a-z0-9]+)*$')
SECTION = re.compile(r'^[a-z][a-z0-9-]{0,31}$')
EXERCISE_ID = re.compile(r'^[A-Za-z0-9_-]{1,32}$')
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


def _exercises(lesson_id: str, section: str) -> List[GrammarExercise]:
    level_of(lesson_id)
    return list(GrammarExercise.objects.filter(lesson_id=lesson_id, section=section, is_active=True))


def lesson_exercises(lesson_id: str) -> Dict[str, Any]:
    """The lesson's exercises as the learner sees them: no answers, no explanations."""
    level_of(lesson_id)
    rows = GrammarExercise.objects.filter(lesson_id=lesson_id, is_active=True)
    rng = random.Random()
    out: Dict[str, Any] = {'lessonId': lesson_id, 'practice': [], 'assessment': []}
    for row in rows:
        out[row.section].append(public_exercise(row.data, rng))
    if not out['practice'] and not out['assessment']:
        raise GrammarError('This lesson has no exercises yet.', 404)
    return out


def _signed_in(user) -> bool:
    return bool(user and user.is_authenticated)


@transaction.atomic
def record_practice(user, lesson_id: str, correct: bool) -> LessonProgress:
    """One practice exercise, marked by the server (first try only)."""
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


def check_practice(user, lesson_id: str, exercise_id: Any, response: Any, first: Any) -> Dict[str, Any]:
    """Mark one practice answer. Only practice exercises can be checked one by one: checking
    assessment questions here would hand out the test's answers.

    A signed-in learner's first try counts towards practice accuracy; demo learners (no
    account) get the verdict and keep their progress in the browser.
    """
    if not isinstance(exercise_id, str) or not EXERCISE_ID.match(exercise_id):
        raise GrammarError('Unknown exercise.', 404)
    level_of(lesson_id)
    ex = GrammarExercise.objects.filter(
        lesson_id=lesson_id, exercise_id=exercise_id, section=GrammarExercise.Section.PRACTICE, is_active=True,
    ).first()
    if ex is None:
        raise GrammarError('Unknown exercise.', 404)
    verdict = evaluate(ex.data, response)
    out: Dict[str, Any] = {'verdict': verdict}
    if _signed_in(user) and first is True:
        out['lesson'] = lesson_json(record_practice(user, lesson_id, verdict['correct']))
    return out


def grade(lesson_id: str, answers: Any) -> Dict[str, Any]:
    """Mark a whole assessment. `answers` maps exercise id to the learner's response;
    a question left out counts as wrong."""
    if not isinstance(answers, dict):
        raise GrammarError('"answers" must map each question id to an answer.')
    items = _exercises(lesson_id, GrammarExercise.Section.ASSESSMENT)
    if not items:
        raise GrammarError('This lesson has no assessment yet.', 404)
    verdicts = [(ex, evaluate(ex.data, answers.get(ex.exercise_id))) for ex in items]
    correct = sum(v['correct'] for _, v in verdicts)
    total = len(items)
    score = round(100 * correct / total)

    parts: 'OrderedDict[str, Dict[str, Any]]' = OrderedDict()
    for ex, v in verdicts:
        p = parts.setdefault(ex.type, {'type': ex.type, 'label': EXERCISE_LABELS[ex.type], 'correct': 0, 'total': 0})
        p['total'] += 1
        p['correct'] += int(v['correct'])
    return {
        'score': score, 'passed': score >= PASS_MARK, 'correct': correct, 'total': total,
        'parts': list(parts.values()),
        '_review': [{'id': ex.exercise_id, 'verdict': v} for ex, v in verdicts],
    }


def assessment_result(result: Dict[str, Any]) -> Dict[str, Any]:
    """What the learner is shown. The answers are revealed only once the test is passed;
    after a failed attempt they see their score per question type, so a retake still
    tests what they know instead of what the last attempt told them."""
    out = {k: v for k, v in result.items() if k != '_review'}
    out['review'] = result['_review'] if result['passed'] else None
    return out


@transaction.atomic
def record_assessment(user, lesson_id: str, answers: Any) -> Dict[str, Any]:
    result = grade(lesson_id, answers)
    out = assessment_result(result)
    if not _signed_in(user):
        return out

    row = _get_or_start(user, lesson_id)
    score, passed = result['score'], result['passed']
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
        correct=result['correct'], total=result['total'], score=score, passed=passed,
    )
    out.update(newlyCompleted=newly_completed, lesson=lesson_json(row))
    return out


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
