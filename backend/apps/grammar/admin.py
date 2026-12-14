from django import forms
from django.contrib import admin
from unfold.admin import ModelAdmin

from .models import GrammarActivity, GrammarExercise, LessonProgress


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


class ExerciseForm(forms.ModelForm):
    class Meta:
        model = GrammarExercise
        fields = ('lesson_id', 'section', 'position', 'is_active', 'data')
        widgets = {'data': forms.Textarea(attrs={'rows': 24, 'style': 'font-family: monospace; width: 100%'})}


@admin.register(GrammarExercise)
class GrammarExerciseAdmin(ModelAdmin):
    """Practice and final-assessment questions. Saving checks the exercise with the same
    checker learners are marked by: every listed answer must be accepted, every trap rejected."""

    form = ExerciseForm
    list_display = ('lesson_id', 'section', 'position', 'exercise_id', 'type', 'is_active', 'updated_at')
    list_filter = ('level', 'section', 'type', 'is_active')
    list_editable = ('is_active',)
    search_fields = ('lesson_id', 'exercise_id')
    ordering = ('lesson_id', 'section', 'position')
