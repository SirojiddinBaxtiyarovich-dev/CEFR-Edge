"""Telegram bot links."""
import secrets

from django.conf import settings
from django.db import models


def new_class_code() -> str:
    """Kept only because migration 0001 references it (classrooms were removed)."""
    return ''.join(secrets.choice('ABCDEFGHJKLMNPQRSTUVWXYZ23456789') for _ in range(6))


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
