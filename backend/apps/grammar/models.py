"""Grammar Academy: exercises and progress.

A lesson's theory (rules, examples, mistakes) lives in the frontend
(src/grammar/content/<level>/<id>.json). Its exercises live here, in GrammarExercise, so the
answers never reach the browser: the server checks every answer and computes every score.
They are seeded from apps/grammar/content and edited in the admin afterwards.

What the learner actually did:

* LessonProgress: one row per learner and lesson (opened, practice accuracy, assessment scores).
* GrammarActivity: the learning history (lesson started, practice per day, every assessment).

Nothing here is invented: a row exists only after the learner opened a lesson.
"""
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone

from .checker import EXERCISE_LABELS, validate_exercise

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


class GrammarExercise(models.Model):
    """One practice or assessment exercise, answers included (never sent to the browser as is)."""

    class Section(models.TextChoices):
        PRACTICE = 'practice', 'Practice'
        ASSESSMENT = 'assessment', 'Final assessment'

    lesson_id = models.CharField(max_length=64, db_index=True, help_text='e.g. a1-to-be (the lesson file name)')
    level = models.CharField(max_length=2, editable=False)
    section = models.CharField(max_length=12, choices=Section.choices)
    position = models.PositiveSmallIntegerField(default=0, help_text='Order within the section, smallest first')
    exercise_id = models.CharField(max_length=32, editable=False)
    type = models.CharField(max_length=12, editable=False, choices=list(EXERCISE_LABELS.items()))
    data = models.JSONField(help_text='The exercise, answers included. See docs/GRAMMAR_CONTENT.md for each type.')
    is_active = models.BooleanField(default=True, help_text='Inactive exercises are not shown or marked')
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['lesson_id', 'section', 'position', 'pk']
        constraints = [
            models.UniqueConstraint(fields=['lesson_id', 'exercise_id'], name='unique_grammar_exercise_per_lesson'),
        ]

    def __str__(self):
        return f'{self.lesson_id} · {self.section} · {self.exercise_id}'

    def clean(self):
        from .services import LESSON_ID  # avoid a circular import

        errors = {}
        if not LESSON_ID.match(self.lesson_id or ''):
            errors['lesson_id'] = 'Use the lesson file name, e.g. "b1-present-perfect".'
        problems = validate_exercise(self.data)
        if problems:
            errors['data'] = problems
        elif (GrammarExercise.objects.filter(lesson_id=self.lesson_id, exercise_id=self.data['id'])
              .exclude(pk=self.pk).exists()):
            errors['data'] = f'This lesson already has an exercise with id "{self.data["id"]}".'
        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        # id, type and level are read from the content, so they can never disagree with it
        self.exercise_id = self.data['id']
        self.type = self.data['type']
        self.level = self.lesson_id[:2].upper()
        super().save(*args, **kwargs)
