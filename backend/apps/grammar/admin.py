from django.contrib import admin
from unfold.admin import ModelAdmin

from .models import GrammarActivity, LessonProgress


class ReadOnly(ModelAdmin):
    """Progress is written only by the learner's own activity."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(LessonProgress)
class LessonProgressAdmin(ReadOnly):
    list_display = ('user', 'lesson_id', 'level', 'status', 'best_score', 'practice_correct', 'practice_total', 'last_opened_at')
    list_filter = ('level', 'status')
    search_fields = ('user__username', 'lesson_id')


@admin.register(GrammarActivity)
class GrammarActivityAdmin(ReadOnly):
    list_display = ('user', 'kind', 'lesson_id', 'level', 'score', 'passed', 'created_at')
    list_filter = ('kind', 'level')
    search_fields = ('user__username', 'lesson_id')
