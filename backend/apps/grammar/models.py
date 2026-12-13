"""Grammar Academy progress.

Lesson content lives in the frontend (src/grammar/content/<level>/<id>.json) so it can be
edited without touching code. The server stores only what the learner actually did:

* LessonProgress: one row per learner and lesson (opened, practice accuracy, assessment scores).
* GrammarActivity: the learning history (lesson started, practice per day, every assessment).

Nothing here is invented: a row exists only after the learner opened a lesson.
"""
from django.conf import settings
from django.db import models
from django.utils import timezone

PASS_MARK = 70  # percent needed in the final assessment to complete a lesson


class LessonProgress(models.Model):
    class Status(models.TextChoices):
        IN_PROGRESS = 'in_progress', 'In progress'
        COMPLETED = 'completed', 'Completed'

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='grammar_lessons')
    lesson_id = models.CharField(max_length=64)
    level = models.CharField(max_length=2, db_index=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.IN_PROGRESS)
    practice_correct = models.PositiveIntegerField(default=0)
    practice_total = models.PositiveIntegerField(default=0)
    best_score = models.PositiveSmallIntegerField(null=True, blank=True, help_text='Best assessment score, percent')
    last_score = models.PositiveSmallIntegerField(null=True, blank=True)
    assessment_attempts = models.PositiveSmallIntegerField(default=0)
    last_section = models.CharField(max_length=32, blank=True)
    started_at = models.DateTimeField(auto_now_add=True)
    last_opened_at = models.DateTimeField(default=timezone.now)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-last_opened_at']
        constraints = [models.UniqueConstraint(fields=['user', 'lesson_id'], name='unique_grammar_lesson_per_user')]

    def __str__(self):
        return f'{self.user} · {self.lesson_id} · {self.status}'


class GrammarActivity(models.Model):
    class Kind(models.TextChoices):
        STARTED = 'started', 'Lesson started'
        PRACTICE = 'practice', 'Practice'
        ASSESSMENT = 'assessment', 'Assessment'

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='grammar_activity')
    lesson_id = models.CharField(max_length=64)
    level = models.CharField(max_length=2)
    kind = models.CharField(max_length=12, choices=Kind.choices)
    correct = models.PositiveIntegerField(default=0)
    total = models.PositiveIntegerField(default=0)
    score = models.PositiveSmallIntegerField(null=True, blank=True)
    passed = models.BooleanField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name_plural = 'Grammar activity'

    def __str__(self):
        return f'{self.user} · {self.kind} · {self.lesson_id}'
