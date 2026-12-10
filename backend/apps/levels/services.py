"""Progression rules. Everything that decides a learner's level lives here, on the server.

A learner leaves level N only when the LATEST submission of each of the four skills (listening,
reading, writing, speaking) reached that skill's threshold for level N. A high total can never
compensate for a weak skill. A failed skill can be retaken on its own; passed skills are kept.
"""
import logging
from datetime import timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from ai_engine.services import AIServiceError, GeminiService

from . import mock_exam
from .config import SKILLS, get_config
from .models import LevelProgress, MockAttempt, SkillResult

logger = logging.getLogger(__name__)
gemini = GeminiService()

AUTO_SKILLS = ('listening', 'reading')
AI_SKILLS = ('writing', 'speaking')


class LevelError(Exception):
    """A rule violation that maps to an HTTP error."""

    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.message, self.status = message, status


def get_progress(user) -> LevelProgress:
    return LevelProgress.objects.get_or_create(user=user)[0]


def cefr_for_percent(percent: float) -> str:
    """Display-only CEFR band for an automatically marked skill."""
    for limit, label in ((93, 'C2'), (80, 'C1'), (65, 'B2'), (50, 'B1'), (30, 'A2')):
        if percent >= limit:
            return label
    return 'A1'


# ----------------------------------------------------------------- attempts and skill sessions


def open_attempt(user) -> Optional[MockAttempt]:
    return MockAttempt.objects.filter(user=user, status=MockAttempt.OPEN).first()


@transaction.atomic
def start_attempt(user) -> MockAttempt:
    """Open (or return) the mock exam for the learner's CURRENT level. The client cannot choose a level."""
    cfg = get_config()
    progress = LevelProgress.objects.select_for_update().get(pk=get_progress(user).pk)
    if cfg.pass_mark(progress.current_level) is None:
        raise LevelError('You have reached the top level. There is no further exam.', 409)
    existing = open_attempt(user)
    if existing and existing.level == progress.current_level:
        return existing
    if existing:  # the learner's level changed since it was opened: it can never unlock anything
        existing.status = MockAttempt.VOID
        existing.finished_at = timezone.now()
        existing.save()
    try:
        return MockAttempt.objects.create(
            user=user, level=progress.current_level, mock_id=mock_exam.mock_id(), level_before=progress.current_level,
        )
    except IntegrityError:
        raise LevelError('A mock exam is already open.', 409)


def latest_results(attempt: MockAttempt) -> Dict[str, SkillResult]:
    latest: Dict[str, SkillResult] = {}
    for r in attempt.results.all():  # ordered by skill, number
        latest[r.skill] = r
    return latest


def _is_late(result: SkillResult, now) -> bool:
    return now > result.expires_at + timedelta(seconds=get_config().grace_seconds)


def _expire(result: SkillResult, now) -> None:
    result.status = SkillResult.EXPIRED
    result.score, result.passed, result.submitted_at = 0, False, now
    result.save()


def skill_unavailable_reason(skill: str) -> Optional[str]:
    if skill == 'listening' and not mock_exam.listening_available():
        return 'The Listening recordings for this mock exam have not been added yet.'
    return None


@transaction.atomic
def start_skill(user, skill: str):
    """Begin (or resume) one skill. Returns (result, created)."""
    if skill not in SKILLS:
        raise LevelError('Unknown skill.', 404)
    attempt = start_attempt(user)
    reason = skill_unavailable_reason(skill)
    if reason:
        raise LevelError(reason, 503)

    cfg = get_config()
    now = timezone.now()
    latest = latest_results(attempt).get(skill)
    if latest is not None:
        if latest.passed:
            raise LevelError('You already passed this skill. Only skills you have not passed can be retaken.', 409)
        if latest.status == SkillResult.IN_PROGRESS:
            if not _is_late(latest, now):
                return latest, False
            _expire(latest, now)
        elif latest.status in (SkillResult.PENDING, SkillResult.GRADING):
            raise LevelError('Your last submission is still waiting to be graded.', 409)

    minutes = int(mock_exam.exam()[skill]['minutes'])
    result = SkillResult.objects.create(
        attempt=attempt, skill=skill, number=(latest.number + 1) if latest else 1,
        max_score=cfg.skill_max(skill), pass_mark=cfg.skill_mark(skill, attempt.level),
        expires_at=now + timedelta(minutes=minutes),
    )
    return result, True


def _locked_result(user, skill: str) -> SkillResult:
    attempt = open_attempt(user)
    result = None
    if attempt:
        result = attempt.results.select_for_update().filter(skill=skill).order_by('-number').first()
    if result is None:
        raise LevelError('Start this skill first.', 404)
    return result


def _finish(result: SkillResult, score: int, cefr: str, detail: Dict[str, Any], now) -> None:
    result.status = SkillResult.GRADED
    result.score = score
    result.passed = score >= result.pass_mark
    result.cefr = cefr
    result.detail = detail
    result.graded_at = now
    result.save()
    _advance_if_complete(result.attempt)


@transaction.atomic
def submit_auto_skill(user, skill: str, answers: Any) -> SkillResult:
    """Listening / Reading: mark on the server straight away."""
    result = _locked_result(user, skill)
    if result.status != SkillResult.IN_PROGRESS:
        raise LevelError('This skill has already been submitted.', 409)
    now = timezone.now()
    if _is_late(result, now):
        _expire(result, now)
        return result  # the view reports the expiry
    try:
        clean = mock_exam.validate_answers(skill, answers)
    except ValueError as exc:
        raise LevelError(str(exc))
    marked = mock_exam.mark(skill, clean, reveal=False)
    result.answers = clean
    result.submitted_at = now
    percent = 100 * marked['score'] / result.max_score
    _finish(result, marked['score'], cefr_for_percent(percent),
            {'parts': marked['parts'], 'recommendations': marked['recommendations']}, now)
    return result


def _word_count(text: str) -> int:
    return len(text.split())


@transaction.atomic
def submit_writing(user, answers: Any) -> SkillResult:
    """Store the essays. Grading happens right afterwards (grade_result), outside this transaction."""
    result = _locked_result(user, 'writing')
    if result.status != SkillResult.IN_PROGRESS:
        raise LevelError('This skill has already been submitted.', 409)
    now = timezone.now()
    if _is_late(result, now):
        _expire(result, now)
        return result
    tasks = {t['id']: t for t in mock_exam.exam()['writing']['tasks']}
    if not isinstance(answers, dict) or set(answers) - set(tasks):
        raise LevelError('answers must be an object of task id to text')
    clean = {}
    for task_id in tasks:
        text = answers.get(task_id, '')
        if not isinstance(text, str):
            raise LevelError('each answer must be text')
        if len(text) > 6000:
            raise LevelError('An answer is too long.', 413)
        clean[task_id] = text.strip()
    result.answers = clean
    result.submitted_at = now
    result.status = SkillResult.PENDING
    result.save()
    return result


@transaction.atomic
def submit_speaking(user, recordings: Dict[str, Dict[str, Any]]) -> SkillResult:
    """`recordings` maps task id -> {path, mime, size} of audio the view already stored."""
    result = _locked_result(user, 'speaking')
    if result.status != SkillResult.IN_PROGRESS:
        raise LevelError('This skill has already been submitted.', 409)
    now = timezone.now()
    if _is_late(result, now):
        _expire(result, now)
        return result
    result.answers = recordings
    result.submitted_at = now
    result.status = SkillResult.PENDING
    result.save()
    return result


def speaking_dir(user_id: int, result_id: int) -> Path:
    return Path(settings.MEDIA_ROOT) / 'mock_speaking' / str(user_id) / str(result_id)


def _criteria_score(criteria: Dict[str, Dict[str, Any]]) -> int:
    return round(sum(c['score'] for c in criteria.values()) / max(1, len(criteria)))


def grade_result(user, skill: str) -> SkillResult:
    """AI-grade the learner's pending Writing/Speaking submission against the CEFR rubric.

    Raises AIServiceError if the AI is unavailable; the submission stays pending and can be retried.
    """
    with transaction.atomic():
        result = _locked_result(user, skill)
        if result.status == SkillResult.GRADED or result.status == SkillResult.EXPIRED:
            return result
        if result.status != SkillResult.PENDING:
            raise LevelError('There is nothing waiting to be graded.', 409)
        result.status = SkillResult.GRADING  # claim it so two requests cannot grade twice
        result.save()
        answers = dict(result.answers)
        result_id = result.pk

    try:
        if skill == 'writing':
            report, extra = _grade_writing(answers)
        else:
            report, extra = _grade_speaking(answers)
    except BaseException:
        SkillResult.objects.filter(pk=result_id, status=SkillResult.GRADING).update(status=SkillResult.PENDING)
        raise

    with transaction.atomic():
        result = SkillResult.objects.select_for_update().get(pk=result_id)
        score = _criteria_score(report['criteria']) if extra['hasContent'] else 0
        cefr = report['cefrLevel'] or cefr_for_percent(score)
        if not extra['hasContent']:
            cefr = 'A1'
        detail = {k: report[k] for k in ('criteria', 'tasks', 'strengths', 'recommendations', 'summaryUz')}
        detail['tasks'] = extra['tasks']
        _finish(result, score, cefr, detail, timezone.now())
    return result


def _grade_writing(answers: Dict[str, str]):
    tasks = mock_exam.exam()['writing']['tasks']
    model = mock_exam.model_answers()['writing']
    items = [{
        'id': t['id'], 'prompt': t['prompt'], 'text': answers.get(t['id'], ''),
        'modelAnswer': model[t['id']], 'targetWords': t['targetWords'],
    } for t in tasks]
    has_content = any(_word_count(i['text']) >= 5 for i in items)
    if has_content:
        report = gemini.grade_mock_writing(items)
    else:
        report = _empty_report('writing', [i['id'] for i in items])
    by_id = {t['id']: t for t in report['tasks']}
    out = []
    for t in tasks:
        words = _word_count(answers.get(t['id'], ''))
        task_report = dict(by_id[t['id']])
        if words < 5:
            task_report['score'] = 0
        task_report.update({'title': t['title'], 'words': words, 'targetWords': t['targetWords'],
                            'text': answers.get(t['id'], ''), 'tooShort': words < t['minWords']})
        out.append(task_report)
    return report, {'hasContent': has_content, 'tasks': out}


def _grade_speaking(recordings: Dict[str, Dict[str, Any]]):
    tasks = mock_exam.exam()['speaking']['tasks']
    model = mock_exam.model_answers()['speaking']
    items = []
    for t in tasks:
        rec = recordings.get(t['id'])
        audio = None
        if rec:
            path = Path(rec['path'])
            if path.is_file():
                audio = path.read_bytes()
        items.append({'id': t['id'], 'prompt': t['prompt'], 'modelAnswer': model[t['id']],
                      'audio': audio, 'mime': (rec or {}).get('mime', 'audio/webm')})
    has_content = any(i['audio'] for i in items)
    report = gemini.grade_mock_speaking(items) if has_content else _empty_report('speaking', [i['id'] for i in items])
    by_id = {t['id']: t for t in report['tasks']}
    out = []
    for t, item in zip(tasks, items):
        task_report = dict(by_id[t['id']])
        if not item['audio']:
            task_report['score'] = 0
        task_report.update({'title': t['title'], 'recorded': bool(item['audio'])})
        out.append(task_report)
    return report, {'hasContent': has_content, 'tasks': out}


def _empty_report(skill: str, task_ids: List[str]) -> Dict[str, Any]:
    names = GeminiService.MOCK_RUBRIC[skill]
    return {
        'criteria': {n: {'score': 0, 'comment': 'No answer was submitted.'} for n in names},
        'cefrLevel': 'A1',
        'tasks': [{'id': i, 'score': 0, 'comment': 'No answer.', 'errors': []} for i in task_ids],
        'strengths': [], 'recommendations': ['Submit an answer for every task: an empty task scores zero.'], 'summaryUz': '',
    }


# ----------------------------------------------------------------- progression


def _advance_if_complete(attempt: MockAttempt) -> None:
    """Unlock the next level when every skill's latest result passed. Server-side only."""
    attempt = MockAttempt.objects.select_for_update().get(pk=attempt.pk)
    if attempt.status != MockAttempt.OPEN:
        return
    latest = latest_results(attempt)
    if not all(s in latest and latest[s].passed for s in SKILLS):
        return
    progress = LevelProgress.objects.select_for_update().get(user=attempt.user)
    cfg = get_config()
    advanced = attempt.level == progress.current_level and attempt.level < cfg.max_level
    if advanced:
        progress.current_level = attempt.level + 1
        progress.save()
    attempt.status = MockAttempt.PASSED
    attempt.advanced = advanced
    attempt.level_after = progress.current_level
    attempt.finished_at = timezone.now()
    attempt.save()


# ----------------------------------------------------------------- JSON for the API


def _review_and_detail(result: SkillResult) -> Dict[str, Any]:
    detail = dict(result.detail or {})
    reveal = bool(result.passed)  # correct answers / model answers are shown once the skill is passed
    if result.skill in AUTO_SKILLS and result.status == SkillResult.GRADED:
        marked = mock_exam.mark(result.skill, result.answers, reveal=reveal)
        detail['review'] = marked['review']
        detail['mistakes'] = [r for r in marked['review'] if not r['correct']]
        detail['answersRevealed'] = reveal
    if result.skill in AI_SKILLS and reveal:
        detail['modelAnswers'] = mock_exam.model_answers()[result.skill]
    detail['answersRevealed'] = reveal
    return detail


def result_json(r: SkillResult, full: bool = True) -> Dict[str, Any]:
    cfg = get_config()
    data = {
        'id': r.pk, 'skill': r.skill, 'number': r.number, 'status': r.status,
        'score': r.score, 'maxScore': r.max_score, 'passMark': r.pass_mark, 'passed': r.passed,
        'cefr': r.cefr, 'startedAt': r.started_at.isoformat(), 'expiresAt': r.expires_at.isoformat(),
        'submittedAt': r.submitted_at.isoformat() if r.submitted_at else None,
        'level': r.attempt.level, 'levelCefr': cfg.label(r.attempt.level),
    }
    if full and r.status in (SkillResult.GRADED, SkillResult.EXPIRED):
        data['detail'] = _review_and_detail(r)
    return data


def _skill_state(result: Optional[SkillResult]) -> str:
    if result is None:
        return 'not_started'
    if result.status == SkillResult.IN_PROGRESS:
        return 'in_progress'
    if result.status in (SkillResult.PENDING, SkillResult.GRADING):
        return 'grading'
    return 'passed' if result.passed else 'failed'


def attempt_json(attempt: MockAttempt, with_detail: bool = False) -> Dict[str, Any]:
    cfg = get_config()
    exam_data = mock_exam.exam()
    latest = latest_results(attempt)
    tries = {}
    for r in attempt.results.all():
        tries[r.skill] = tries.get(r.skill, 0) + 1
    skills = {}
    for s in SKILLS:
        r = latest.get(s)
        skills[s] = {
            'state': _skill_state(r),
            'passMark': cfg.skill_mark(s, attempt.level), 'max': cfg.skill_max(s),
            'minutes': int(exam_data[s]['minutes']), 'tries': tries.get(s, 0),
            'unavailableReason': skill_unavailable_reason(s) if attempt.status == MockAttempt.OPEN else None,
            'latest': result_json(r, full=with_detail) if r else None,
        }
    return {
        'id': attempt.pk, 'level': attempt.level, 'cefr': cfg.label(attempt.level), 'status': attempt.status,
        'advanced': attempt.advanced, 'levelBefore': attempt.level_before, 'levelAfter': attempt.level_after,
        'startedAt': attempt.started_at.isoformat(),
        'finishedAt': attempt.finished_at.isoformat() if attempt.finished_at else None,
        'skills': skills,
        'passedCount': sum(1 for s in skills.values() if s['state'] == 'passed'),
    }


def progress_json(user) -> Dict[str, Any]:
    cfg = get_config()
    progress = get_progress(user)
    level = progress.current_level
    attempt = open_attempt(user)
    attempts = list(MockAttempt.objects.filter(user=user).prefetch_related('results')[:15])
    done = [a for a in attempts if a.status != MockAttempt.OPEN]
    passed_levels = {a.level for a in attempts if a.status == MockAttempt.PASSED}
    exam_data = mock_exam.exam()
    levels = [
        {
            'level': n, 'cefr': cfg.label(n), 'thresholds': cfg.thresholds(n),
            'status': 'passed' if n < level else 'current' if n == level else 'locked',
            'examPassed': n in passed_levels,
        }
        for n in range(1, cfg.max_level + 1)
    ]
    return {
        'currentLevel': level, 'cefr': cfg.label(level), 'maxLevel': cfg.max_level,
        'atTopLevel': level >= cfg.max_level,
        'thresholds': cfg.thresholds(level),
        'mock': {
            'id': exam_data['id'], 'title': exam_data['title'],
            'listeningAvailable': mock_exam.listening_available(),
            'questionsPerExam': cfg.questions_per_exam,
        },
        'levels': levels,
        'unavailable': {s: skill_unavailable_reason(s) for s in SKILLS},
        'attempt': attempt_json(attempt) if attempt else None,
        'history': [attempt_json(a) for a in done],
    }
