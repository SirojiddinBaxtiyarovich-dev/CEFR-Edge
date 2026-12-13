"""Speaking session model - tracks user progress."""
from django.db import models
from django.conf import settings


class SpeakingSession(models.Model):
    """Model for tracking speaking practice sessions."""
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='speaking_sessions',
    )
    topic = models.CharField(max_length=100, default='daily')
    level = models.CharField(max_length=2, choices=[
        ('A1', 'A1'), ('A2', 'A2'), ('B1', 'B1'), 
        ('B2', 'B2'), ('C1', 'C1'), ('C2', 'C2'),
    ])
    score = models.IntegerField(default=0)
    word_count = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        verbose_name = 'Speaking Session'
        ordering = ['-created_at']
    
    def __str__(self):
        return f"{self.user.username} - {self.topic} ({self.score})"

class MockExam(models.Model):
    """A finished speaking mock exam with the AI examiner's report."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='mock_exams')
    band = models.DecimalField('IELTS band', max_digits=2, decimal_places=1)
    cefr_level = models.CharField('CEFR', max_length=2)
    fluency = models.DecimalField(max_digits=2, decimal_places=1)
    lexical = models.DecimalField(max_digits=2, decimal_places=1)
    grammar = models.DecimalField(max_digits=2, decimal_places=1)
    pronunciation = models.DecimalField(max_digits=2, decimal_places=1)
    answers = models.JSONField(default=list, help_text='Questions and transcripts')
    report = models.JSONField(default=dict, help_text='Full AI report')
    word_count = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = 'Mock exam'
        verbose_name_plural = 'Mock exams'
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.user.username} — band {self.band} ({self.cefr_level})'
