"""Database models for the level progression system.

* ExamQuestion: the question bank (editable in the admin).
* LevelProgress: one row per learner holding their current level. Only the
  progression service changes it; no API accepts a level from the client.
* LevelExamAttempt: every attempt is its own row and a finished attempt is
  immutable, so a passing result can never be overwritten or lost.

Level exam scores are completely separate from XP ("preparation points"): XP never
appears in this app.

Level progression is decided by the four-skill MOCK EXAM:

* MockAttempt: one try at the mock exam for a learner's current level.
* SkillResult: one graded submission of one skill (listening, reading, writing, speaking). A skill
  that was not passed can be retaken; every submission stays as history and the latest one counts.

ExamQuestion / LevelExamAttempt belong to the retired multiple-choice quiz. They are kept so earlier
history is never lost, but nothing creates new rows any more.
"""
from django.conf import settings
from django.db import models
from django.db.models import Q


class ExamQuestion(models.Model):
    SKILLS = [('grammar', 'Grammar'), ('vocabulary', 'Vocabulary'), ('reading', 'Reading')]

    level = models.PositiveSmallIntegerField(db_index=True)
    skill = models.CharField(max_length=12, choices=SKILLS)
    text = models.TextField()
    options = models.JSONField(help_text='Exactly four answer options')
    correct_index = models.PositiveSmallIntegerField(help_text='Position (0-3) of the correct option in "options"')
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ['level', 'id']
        constraints = [models.UniqueConstraint(fields=['level', 'text'], name='unique_question_per_level')]

    def __str__(self):
        return f'L{self.level} · {self.text[:60]}'

    def clean(self):
        from django.core.exceptions import ValidationError
        if not isinstance(self.options, list) or len(self.options) != 4 or len(set(map(str, self.options))) != 4:
            raise ValidationError({'options': 'Provide exactly four different options.'})
        if not 0 <= (self.correct_index or 0) <= 3:
            raise ValidationError({'correct_index': 'Must be between 0 and 3.'})


class LevelProgress(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='level_progress')
    current_level = models.PositiveSmallIntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'{self.user} — level {self.current_level}'


class LevelExamAttempt(models.Model):
    IN_PROGRESS, SUBMITTED, EXPIRED = 'in_progress', 'submitted', 'expired'
    STATUSES = [(IN_PROGRESS, 'In progress'), (SUBMITTED, 'Submitted'), (EXPIRED, 'Expired')]

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='level_attempts')
    level = models.PositiveSmallIntegerField(db_index=True)
    status = models.CharField(max_length=12, choices=STATUSES, default=IN_PROGRESS)

    # Server-side snapshot: shuffled question order, option order and the correct
    # position for each question, so later edits to the bank cannot change grading.
    layout = models.JSONField(default=list)
    answers = models.JSONField(default=list, blank=True)

    total = models.PositiveSmallIntegerField()
    pass_mark = models.PositiveSmallIntegerField()
    score = models.PositiveSmallIntegerField(null=True, blank=True)
    passed = models.BooleanField(null=True, blank=True)
    advanced = models.BooleanField(default=False)
    level_before = models.PositiveSmallIntegerField()
    level_after = models.PositiveSmallIntegerField(null=True, blank=True)

    started_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    submitted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-started_at', '-id']
        constraints = [
            # A learner can only have one exam open at a time
            models.UniqueConstraint(
                fields=['user'], condition=Q(status='in_progress'), name='one_open_attempt_per_user',
            ),
        ]

    def __str__(self):
        return f'{self.user} L{self.level} #{self.pk} {self.status} {self.score}/{self.total}'

    def save(self, *args, **kwargs):
        # Finished attempts are history: refuse any later modification
        if self.pk:
            old = type(self).objects.filter(pk=self.pk).values_list('status', flat=True).first()
            if old in (self.SUBMITTED, self.EXPIRED):
                raise PermissionError('A finished exam attempt cannot be modified.')
        super().save(*args, **kwargs)


class MockAttempt(models.Model):
    """One try at the four-skill mock exam for the learner's current level."""
    OPEN, PASSED, VOID = 'open', 'passed', 'void'
    STATUSES = [(OPEN, 'Open'), (PASSED, 'Passed (level unlocked)'), (VOID, 'Void (level changed)')]

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='mock_attempts')
    level = models.PositiveSmallIntegerField(db_index=True)
    mock_id = models.CharField(max_length=60)
    status = models.CharField(max_length=8, choices=STATUSES, default=OPEN)
    advanced = models.BooleanField(default=False)
    level_before = models.PositiveSmallIntegerField()
    level_after = models.PositiveSmallIntegerField(null=True, blank=True)
    started_at = models.DateTimeField(auto_now_add=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-started_at', '-id']
        constraints = [
            # A learner has only one open mock exam at a time
            models.UniqueConstraint(fields=['user'], condition=Q(status='open'), name='one_open_mock_per_user'),
        ]

    def __str__(self):
        return f'{self.user} L{self.level} mock #{self.pk} {self.status}'


class SkillResult(models.Model):
    """One submission of one skill inside a MockAttempt (the highest `number` is the current one)."""
    IN_PROGRESS, PENDING, GRADING, GRADED, EXPIRED = 'in_progress', 'pending_grading', 'grading', 'graded', 'expired'
    STATUSES = [
        (IN_PROGRESS, 'In progress'), (PENDING, 'Waiting for AI grading'), (GRADING, 'Being graded'),
        (GRADED, 'Graded'), (EXPIRED, 'Expired'),
    ]
    SKILLS = [('listening', 'Listening'), ('reading', 'Reading'), ('writing', 'Writing'), ('speaking', 'Speaking')]

    attempt = models.ForeignKey(MockAttempt, on_delete=models.CASCADE, related_name='results')
    skill = models.CharField(max_length=10, choices=SKILLS)
    number = models.PositiveSmallIntegerField(default=1, help_text='1 for the first try of this skill, 2 for the retake, ...')
    status = models.CharField(max_length=16, choices=STATUSES, default=IN_PROGRESS)

    answers = models.JSONField(default=dict, blank=True, help_text='Listening/Reading: question -> answer. Writing: task -> text. Speaking: task -> recording file')
    score = models.PositiveSmallIntegerField(null=True, blank=True)
    max_score = models.PositiveSmallIntegerField()
    pass_mark = models.PositiveSmallIntegerField(help_text='Threshold in force when the skill was started')
    passed = models.BooleanField(null=True, blank=True)
    cefr = models.CharField(max_length=2, blank=True)
    detail = models.JSONField(default=dict, blank=True, help_text='Per-question review, rubric criteria, errors and feedback')

    started_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    submitted_at = models.DateTimeField(null=True, blank=True)
    graded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['attempt', 'skill', 'number']
        constraints = [
            models.UniqueConstraint(fields=['attempt', 'skill', 'number'], name='unique_skill_try'),
        ]

    def __str__(self):
        return f'{self.attempt} {self.skill} #{self.number} {self.status} {self.score}/{self.max_score}'
