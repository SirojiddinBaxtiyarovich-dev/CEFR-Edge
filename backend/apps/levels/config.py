"""Level progression settings (all configurable from settings / environment).

To leave level N a learner must pass ALL FOUR skills of the mock exam, each against its own
threshold for that level:

* listening / reading : minimum correct answers out of ``questions_per_exam`` (LEVEL_PASS_MARKS)
* writing / speaking  : minimum rubric score out of 100 (LEVEL_WRITING_MARKS / LEVEL_SPEAKING_MARKS)

Every list has one value per level transition, e.g. with "15,17,20,23,26" a learner needs 15/35 on
Listening to leave A1, 17/35 to leave A2 and so on. The number of levels is len(pass marks) + 1;
the last level has no exam because there is nothing left to unlock.
"""
from dataclasses import dataclass
from typing import Dict, List, Optional

from django.conf import settings

SKILLS = ('listening', 'reading', 'writing', 'speaking')


@dataclass(frozen=True)
class LevelConfig:
    pass_marks: List[int]        # listening & reading: correct answers needed
    writing_marks: List[int]     # writing: rubric score (0-100) needed
    speaking_marks: List[int]    # speaking: rubric score (0-100) needed
    labels: List[str]
    questions_per_exam: int      # questions in the Listening and in the Reading paper
    grace_seconds: int           # extra time tolerated after a skill's time limit

    @property
    def max_level(self) -> int:
        return len(self.pass_marks) + 1

    def pass_mark(self, level: int) -> Optional[int]:
        """Minimum Listening/Reading score to leave `level`, or None on the top level."""
        return self.pass_marks[level - 1] if 1 <= level <= len(self.pass_marks) else None

    def skill_mark(self, skill: str, level: int) -> Optional[int]:
        """Pass threshold of one skill for `level` (None on the top level)."""
        table = {
            'listening': self.pass_marks, 'reading': self.pass_marks,
            'writing': self.writing_marks, 'speaking': self.speaking_marks,
        }[skill]
        return table[level - 1] if 1 <= level <= len(table) else None

    def skill_max(self, skill: str) -> int:
        return self.questions_per_exam if skill in ('listening', 'reading') else 100

    def thresholds(self, level: int) -> Optional[Dict[str, Dict[str, int]]]:
        if self.pass_mark(level) is None:
            return None
        return {s: {'passMark': self.skill_mark(s, level), 'max': self.skill_max(s)} for s in SKILLS}

    def label(self, level: int) -> str:
        return self.labels[level - 1] if 1 <= level <= len(self.labels) else ''


def get_config() -> LevelConfig:
    raw = getattr(settings, 'LEVEL_PROGRESSION', {})
    cfg = LevelConfig(
        pass_marks=list(raw.get('pass_marks', [15, 17, 20, 23, 26])),
        writing_marks=list(raw.get('writing_marks', [40, 45, 50, 55, 60])),
        speaking_marks=list(raw.get('speaking_marks', [40, 45, 50, 55, 60])),
        labels=list(raw.get('labels', ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])),
        questions_per_exam=int(raw.get('questions_per_exam', 35)),
        grace_seconds=int(raw.get('grace_seconds', 120)),
    )
    validate(cfg)
    return cfg


def validate(cfg: LevelConfig) -> None:
    """Fail loudly on a nonsensical configuration instead of mis-grading learners."""
    if not cfg.pass_marks:
        raise ValueError('LEVEL_PASS_MARKS needs at least one value')
    if cfg.questions_per_exam < 1:
        raise ValueError('questions_per_exam must be positive')
    for mark in cfg.pass_marks:
        if not 1 <= mark <= cfg.questions_per_exam:
            raise ValueError(f'pass mark {mark} must be between 1 and {cfg.questions_per_exam}')
    for name, marks in (('writing', cfg.writing_marks), ('speaking', cfg.speaking_marks)):
        if len(marks) != len(cfg.pass_marks):
            raise ValueError(f'{name} marks need exactly one value per level transition ({len(cfg.pass_marks)})')
        if any(not 1 <= m <= 100 for m in marks):
            raise ValueError(f'{name} marks must be between 1 and 100')
        if marks != sorted(marks):
            raise ValueError(f'{name} marks must not decrease from one level to the next')
    if cfg.pass_marks != sorted(cfg.pass_marks):
        raise ValueError('pass marks must not decrease from one level to the next')
    if len(cfg.labels) < cfg.max_level:
        raise ValueError('there must be a label for every level')
