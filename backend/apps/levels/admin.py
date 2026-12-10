from django.contrib import admin
from unfold.admin import ModelAdmin

from .models import ExamQuestion, LevelExamAttempt, LevelProgress, MockAttempt, SkillResult


@admin.register(ExamQuestion)
class ExamQuestionAdmin(ModelAdmin):
    list_display = ('level', 'skill', 'text', 'is_active')
    list_filter = ('level', 'skill', 'is_active')
    search_fields = ('text',)


@admin.register(LevelProgress)
class LevelProgressAdmin(ModelAdmin):
    """Read-only: levels change only by passing an exam."""
    list_display = ('user', 'current_level', 'updated_at')
    search_fields = ('user__username',)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(LevelExamAttempt)
class LevelExamAttemptAdmin(ModelAdmin):
    """Read-only history of every attempt."""
    list_display = ('user', 'level', 'status', 'score', 'total', 'pass_mark', 'passed', 'advanced', 'started_at')
    list_filter = ('level', 'status', 'passed', 'advanced')
    search_fields = ('user__username',)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class ReadOnlyAdmin(ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(MockAttempt)
class MockAttemptAdmin(ReadOnlyAdmin):
    """Read-only history of every four-skill mock exam."""
    list_display = ('user', 'level', 'status', 'advanced', 'started_at', 'finished_at')
    list_filter = ('level', 'status', 'advanced')
    search_fields = ('user__username',)


@admin.register(SkillResult)
class SkillResultAdmin(ReadOnlyAdmin):
    """Read-only: every graded skill submission with score, threshold and feedback."""
    list_display = ('attempt', 'skill', 'number', 'status', 'score', 'max_score', 'pass_mark', 'passed', 'cefr', 'submitted_at')
    list_filter = ('skill', 'status', 'passed')
    search_fields = ('attempt__user__username',)
