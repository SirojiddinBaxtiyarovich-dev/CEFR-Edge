from django.contrib import admin
from unfold.admin import ModelAdmin, TabularInline
from unfold.decorators import display

from .models import Assignment, Classroom, ClassroomMember, TelegramChat


class MemberInline(TabularInline):
    model = ClassroomMember
    extra = 0
    autocomplete_fields = ['student']
    readonly_fields = ['joined_at']


class AssignmentInline(TabularInline):
    model = Assignment
    extra = 0
    fields = ['title', 'kind', 'due_date', 'created_at']
    readonly_fields = ['created_at']


@admin.register(Classroom)
class ClassroomAdmin(ModelAdmin):
    list_display = ['name', 'teacher', 'display_code', 'student_count', 'created_at']
    search_fields = ['name', 'code', 'teacher__username']
    list_select_related = ['teacher']
    autocomplete_fields = ['teacher']
    readonly_fields = ['code', 'created_at']
    inlines = [MemberInline, AssignmentInline]

    @display(description='Kod', label=True)
    def display_code(self, obj):
        return obj.code

    @display(description="O'quvchilar")
    def student_count(self, obj):
        return obj.memberships.count()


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
