from django import forms
from django.contrib import admin, messages
from django.shortcuts import redirect
from django.urls import reverse
from django.utils import timezone
from django.utils.html import format_html
from google.genai import errors as genai_errors
from unfold.admin import ModelAdmin
from unfold.decorators import action, display
from unfold.enums import ActionVariant
from unfold.widgets import UnfoldAdminPasswordToggleWidget

from .models import AISettings, GeminiAPIKey
from .services import _get_client, _is_invalid_key_error, _models

STATUS_LABELS = {
    GeminiAPIKey.Status.ACTIVE.label: 'success',
    GeminiAPIKey.Status.EXHAUSTED.label: 'warning',
    GeminiAPIKey.Status.INVALID.label: 'danger',
    "O'chirilgan": 'info',
}


class GeminiAPIKeyForm(forms.ModelForm):
    api_key = forms.CharField(
        label='API kalit',
        required=False,
        strip=True,
        widget=UnfoldAdminPasswordToggleWidget(render_value=False),
        help_text="Google AI Studio → «Get API key» dan nusxa olib qo'ying. "
                  "Mavjud kalitni o'zgartirmoqchi bo'lmasangiz, bo'sh qoldiring.",
    )

    class Meta:
        model = GeminiAPIKey
        fields = ['name', 'api_key', 'is_enabled', 'priority', 'daily_token_limit']

    def clean_api_key(self):
        value = self.cleaned_data.get('api_key', '')
        if not value:
            if self.instance.pk:
                return self.instance.api_key  # keep the stored key
            raise forms.ValidationError('API kalitni kiriting.')
        if len(value) < 20 or ' ' in value:
            raise forms.ValidationError("Bu API kalitga o'xshamaydi. AI Studio'dan to'liq nusxa oling.")
        clash = GeminiAPIKey.objects.filter(api_key=value).exclude(pk=self.instance.pk)
        if clash.exists():
            raise forms.ValidationError('Bu kalit allaqachon qo\'shilgan.')
        return value

    def save(self, commit=True):
        obj = super().save(commit=False)
        # A new or replaced key starts fresh
        if 'api_key' in self.changed_data and self.cleaned_data.get('api_key') != self.initial.get('api_key'):
            obj.status = GeminiAPIKey.Status.ACTIVE
            obj.blocked_until = None
            obj.last_error = ''
        if commit:
            obj.save()
        return obj


@admin.register(GeminiAPIKey)
class GeminiAPIKeyAdmin(ModelAdmin):
    form = GeminiAPIKeyForm
    list_display = ['name', 'display_key', 'display_status', 'display_usage', 'requests_today_display', 'last_used_at', 'priority']
    list_display_links = ['name']
    list_editable = ['priority']
    list_filter = ['status', 'is_enabled']
    search_fields = ['name']
    readonly_fields = [
        'display_status', 'blocked_until', 'last_error', 'display_usage',
        'requests_today_display', 'tokens_total', 'requests_total', 'last_used_at', 'created_at', 'updated_at',
    ]
    actions = ['reactivate_selected']
    actions_row = ['row_reactivate']
    actions_detail = ['detail_test_key', 'detail_reactivate']
    warn_unsaved_form = True

    fieldsets = (
        ('Kalit', {
            'fields': ('name', 'api_key', 'is_enabled'),
            'description': "Limit tugasa: yangi kalit qo'shing yoki «Qayta faollashtirish» tugmasini bosing. "
                           "Server qayta ishga tushirilmaydi — o'zgarish darhol ishlaydi.",
        }),
        ('Limit va navbat', {'fields': ('priority', 'daily_token_limit')}),
        ('Holat', {'fields': ('display_status', 'blocked_until', 'last_error')}),
        ('Sarf', {'fields': ('display_usage', 'requests_today_display', 'tokens_total', 'requests_total', 'last_used_at')}),
        ('Tarix', {'fields': ('created_at', 'updated_at'), 'classes': ['collapse']}),
    )

    # --- columns -------------------------------------------------------------

    @display(description='Kalit')
    def display_key(self, obj):
        return format_html('<code>{}</code>', obj.masked_key)

    @display(description='Holati', ordering='status', label=STATUS_LABELS)
    def display_status(self, obj):
        if not obj.is_enabled:
            return "O'chirilgan"
        if obj.status == GeminiAPIKey.Status.EXHAUSTED and obj.blocked_until and obj.blocked_until <= timezone.now():
            return GeminiAPIKey.Status.ACTIVE.label  # cooldown is over
        if obj.status == GeminiAPIKey.Status.ACTIVE and obj.daily_token_limit and obj.tokens_used_today() >= obj.daily_token_limit:
            return GeminiAPIKey.Status.EXHAUSTED.label
        return obj.get_status_display()

    @display(description='Bugungi tokenlar')
    def display_usage(self, obj):
        used = obj.tokens_used_today()
        if not obj.daily_token_limit:
            return f'{used:,}'.replace(',', ' ')
        pct = min(100, round(used * 100 / obj.daily_token_limit))
        return f"{used:,} / {obj.daily_token_limit:,} ({pct}%)".replace(',', ' ')

    @display(description="Bugungi so'rovlar")
    def requests_today_display(self, obj):
        return obj.requests_used_today()

    # --- actions -------------------------------------------------------------

    @admin.action(description='Tanlanganlarni qayta faollashtirish')
    def reactivate_selected(self, request, queryset):
        for key in queryset:
            key.reactivate()
        messages.success(request, f'{queryset.count()} ta kalit qayta faollashtirildi.')

    @action(description='Qayta faollashtirish', icon='restart_alt')
    def row_reactivate(self, request, object_id):
        GeminiAPIKey.objects.get(pk=object_id).reactivate()
        messages.success(request, 'Kalit qayta faollashtirildi.')
        return redirect(reverse('admin:ai_engine_geminiapikey_changelist'))

    @action(description='Qayta faollashtirish', icon='restart_alt', variant=ActionVariant.WARNING)
    def detail_reactivate(self, request, object_id):
        GeminiAPIKey.objects.get(pk=object_id).reactivate()
        messages.success(request, 'Kalit qayta faollashtirildi.')
        return redirect(reverse('admin:ai_engine_geminiapikey_change', args=[object_id]))

    @action(description='Kalitni tekshirish', icon='wifi_tethering', variant=ActionVariant.PRIMARY)
    def detail_test_key(self, request, object_id):
        key = GeminiAPIKey.objects.get(pk=object_id)
        model = _models()[0]
        try:
            # Metadata request: checks the key without spending generation quota
            _get_client(key.api_key).models.get(model=model)
        except genai_errors.APIError as e:
            if _is_invalid_key_error(e):
                key.mark_invalid(str(e))
                messages.error(request, "Kalit noto'g'ri yoki bloklangan. Google AI Studio'dan yangi kalit oling.")
            else:
                messages.warning(request, f'Google javobi: {e.code} {e.status}. Birozdan keyin qayta urinib ko\'ring.')
        except Exception as e:  # network problems etc.
            messages.error(request, f"Google'ga ulanib bo'lmadi: {e.__class__.__name__}")
        else:
            if key.status == GeminiAPIKey.Status.INVALID:
                key.reactivate()
            messages.success(request, f'Kalit ishlayapti ✓ (model: {model})')
        return redirect(reverse('admin:ai_engine_geminiapikey_change', args=[object_id]))


@admin.register(AISettings)
class AISettingsAdmin(ModelAdmin):
    fieldsets = (
        ('Modellar', {'fields': ('model', 'fallback_model')}),
        ('Zaxira', {'fields': ('use_env_key',)}),
    )

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def changelist_view(self, request, extra_context=None):
        obj = AISettings.load()
        return redirect(reverse('admin:ai_engine_aisettings_change', args=[obj.pk]))
