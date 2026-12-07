"""Classrooms (teacher mode) and Telegram bot links."""
import secrets

from django.conf import settings
from django.db import models

CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'  # no 0/O/1/I


def new_class_code() -> str:
    return ''.join(secrets.choice(CODE_ALPHABET) for _ in range(6))


class Classroom(models.Model):
    """A teacher's group: students join with a code, the teacher sees their progress."""
    name = models.CharField(max_length=80)
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='classrooms_taught')
    code = models.CharField(max_length=8, unique=True, default=new_class_code)
    students = models.ManyToManyField(
        settings.AUTH_USER_MODEL, through='ClassroomMember', related_name='classrooms_joined', blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = 'Classroom'
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.name} ({self.code})'


class ClassroomMember(models.Model):
    classroom = models.ForeignKey(Classroom, on_delete=models.CASCADE, related_name='memberships')
    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='classroom_memberships')
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ['classroom', 'student']
        ordering = ['joined_at']


class Assignment(models.Model):
    """Homework: done once the student practises that kind of task after it was set."""
    KIND_CHOICES = [
        ('speaking', 'Speaking practice'),
        ('writing', 'Writing task'),
        ('exam', 'Speaking mock exam'),
    ]
    classroom = models.ForeignKey(Classroom, on_delete=models.CASCADE, related_name='assignments')
    title = models.CharField(max_length=120)
    kind = models.CharField(max_length=10, choices=KIND_CHOICES)
    instructions = models.TextField(blank=True, max_length=1000)
    due_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return self.title


class TelegramChat(models.Model):
    """A Telegram chat talking to the bot, optionally linked to a SpeakUz account."""
    chat_id = models.BigIntegerField(unique=True)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='telegram_chat',
    )
    first_name = models.CharField(max_length=100, blank=True)
    tg_username = models.CharField(max_length=64, blank=True)
    reminders = models.BooleanField(default=True)
    current_question = models.CharField(max_length=300, blank=True)
    last_daily = models.DateField(null=True, blank=True)
    last_weekly = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = 'Telegram chat'

    def __str__(self):
        return f'{self.first_name or self.chat_id} → {self.user or "not linked"}'


class TelegramLinkCode(models.Model):
    """One-time code in the bot's deep link (t.me/<bot>?start=<code>)."""
    code = models.CharField(max_length=32, primary_key=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='telegram_codes')
    created_at = models.DateTimeField(auto_now_add=True)

    @classmethod
    def issue(cls, user):
        cls.objects.filter(user=user).delete()
        return cls.objects.create(code=secrets.token_urlsafe(16), user=user)
