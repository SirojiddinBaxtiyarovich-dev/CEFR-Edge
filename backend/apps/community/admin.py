from django.contrib import admin
from unfold.admin import ModelAdmin
from unfold.decorators import display

from .models import TelegramChat


@admin.register(TelegramChat)
class TelegramChatAdmin(ModelAdmin):
    list_display = ['first_name', 'tg_username', 'user', 'display_reminders', 'created_at']
    search_fields = ['first_name', 'tg_username', 'user__username']
    list_select_related = ['user']
    readonly_fields = ['chat_id', 'created_at', 'last_daily', 'last_weekly']
    list_filter = ['reminders']

    @display(description='Eslatma', label={'Yoqilgan': 'success', "O'chirilgan": 'warning'})
    def display_reminders(self, obj):
        return 'Yoqilgan' if obj.reminders else "O'chirilgan"
