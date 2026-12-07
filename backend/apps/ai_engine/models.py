"""Gemini API keys managed from the admin panel.

When a key runs out of quota (Google returns 429 RESOURCE_EXHAUSTED) or hits the
daily token limit set here, the service skips it and moves to the next key. The
admin can add a new key, raise the limit, or press "Qayta faollashtirish" —
no server restart and no .env editing needed.
"""
from datetime import timedelta

from django.db import models
from django.db.models import F
from django.utils import timezone


class GeminiAPIKey(models.Model):
    class Status(models.TextChoices):
        ACTIVE = 'active', 'Faol'
        EXHAUSTED = 'exhausted', 'Limit tugagan'
        INVALID = 'invalid', "Noto'g'ri kalit"

    name = models.CharField('Nomi', max_length=100, help_text="Masalan: «Asosiy kalit» yoki «Zaxira — Aziza akkaunti»")
    api_key = models.CharField(
        'API kalit', max_length=200, unique=True,
        help_text="Google AI Studio'dan olingan kalit (aistudio.google.com → Get API key).",
    )
    is_enabled = models.BooleanField('Yoqilgan', default=True, help_text="O'chirilsa, bu kalit umuman ishlatilmaydi.")
    priority = models.PositiveSmallIntegerField(
        'Navbat', default=1, help_text="Kichik raqam birinchi ishlatiladi. Limiti tugasa keyingisiga o'tiladi.",
    )
    daily_token_limit = models.PositiveIntegerField(
        'Kunlik token limiti', default=0,
        help_text="0 — cheklovsiz (faqat Google limiti). Shu songa yetganda kalit ertagacha to'xtatiladi.",
    )

    status = models.CharField('Holati', max_length=20, choices=Status.choices, default=Status.ACTIVE)
    blocked_until = models.DateTimeField("Qachongacha to'xtatilgan", null=True, blank=True)
    last_error = models.TextField('Oxirgi xato', blank=True)

    usage_date = models.DateField('Hisob sanasi', null=True, blank=True)
    tokens_today = models.PositiveBigIntegerField('Bugungi tokenlar', default=0)
    requests_today = models.PositiveIntegerField("Bugungi so'rovlar", default=0)
    tokens_total = models.PositiveBigIntegerField('Jami tokenlar', default=0)
    requests_total = models.PositiveIntegerField("Jami so'rovlar", default=0)
    last_used_at = models.DateTimeField('Oxirgi ishlatilgan', null=True, blank=True)

    created_at = models.DateTimeField("Qo'shilgan", auto_now_add=True)
    updated_at = models.DateTimeField('Yangilangan', auto_now=True)

    class Meta:
        ordering = ['priority', 'id']
        verbose_name = 'Gemini API kalit'
        verbose_name_plural = 'Gemini API kalitlar'

    def __str__(self):
        return f'{self.name} ({self.masked_key})'

    @property
    def masked_key(self):
        k = self.api_key or ''
        return f'{k[:6]}…{k[-4:]}' if len(k) > 12 else '••••'

    # --- usage -------------------------------------------------------------

    def tokens_used_today(self):
        return self.tokens_today if self.usage_date == timezone.localdate() else 0

    def requests_used_today(self):
        return self.requests_today if self.usage_date == timezone.localdate() else 0

    def is_usable(self, now=None):
        """Enabled, not invalid, not cooling down and under its own daily limit."""
        now = now or timezone.now()
        if not self.is_enabled or self.status == self.Status.INVALID:
            return False
        if self.status == self.Status.EXHAUSTED and self.blocked_until and self.blocked_until > now:
            return False
        if self.daily_token_limit and self.tokens_used_today() >= self.daily_token_limit:
            return False
        return True

    def record_usage(self, tokens: int):
        """Atomically add usage; the daily counters restart on a new day."""
        today = timezone.localdate()
        now = timezone.now()
        base = GeminiAPIKey.objects.filter(pk=self.pk)
        # New day (or first use): reset the daily counters once
        base.exclude(usage_date=today).update(usage_date=today, tokens_today=0, requests_today=0)
        base.update(
            tokens_today=F('tokens_today') + tokens,
            requests_today=F('requests_today') + 1,
            tokens_total=F('tokens_total') + tokens,
            requests_total=F('requests_total') + 1,
            last_used_at=now,
            status=self.Status.ACTIVE,
            blocked_until=None,
        )

    def mark_exhausted(self, error: str, cooldown: timedelta):
        GeminiAPIKey.objects.filter(pk=self.pk).update(
            status=self.Status.EXHAUSTED,
            blocked_until=timezone.now() + cooldown,
            last_error=error[:2000],
        )

    def mark_invalid(self, error: str):
        GeminiAPIKey.objects.filter(pk=self.pk).update(status=self.Status.INVALID, last_error=error[:2000])

    def reactivate(self):
        GeminiAPIKey.objects.filter(pk=self.pk).update(status=self.Status.ACTIVE, blocked_until=None, last_error='')


class AISettings(models.Model):
    """Single row: which Gemini models to use (editable from the admin)."""

    model = models.CharField('Asosiy model', max_length=100, blank=True,
                             help_text="Bo'sh qolsa .env dagi GEMINI_MODEL ishlatiladi.")
    fallback_model = models.CharField('Zaxira model', max_length=100, blank=True,
                                      help_text="Asosiy model band bo'lsa ishlatiladi. Bo'sh qolsa .env dagisi.")
    use_env_key = models.BooleanField(
        ".env dagi kalitni ham ishlatish", default=True,
        help_text="Admin paneldagi barcha kalitlar tugasa, oxirgi zaxira sifatida .env dagi GEMINI_API_KEY ishlatiladi.",
    )
    updated_at = models.DateTimeField('Yangilangan', auto_now=True)

    class Meta:
        verbose_name = 'AI sozlamalari'
        verbose_name_plural = 'AI sozlamalari'

    def __str__(self):
        return 'AI sozlamalari'

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)

    @classmethod
    def load(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj
