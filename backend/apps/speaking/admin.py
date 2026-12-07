from django.contrib import admin
from unfold.admin import ModelAdmin
from unfold.decorators import display

from .models import MockExam, SpeakingSession


@admin.register(SpeakingSession)
class SpeakingSessionAdmin(ModelAdmin):
    list_display = ['user', 'topic', 'display_level', 'display_score', 'word_count', 'created_at']
    list_filter = ['level', 'topic', 'created_at']
    search_fields = ['user__username', 'user__email', 'topic']
    list_select_related = ['user']
    readonly_fields = ['created_at', 'updated_at']
    date_hierarchy = 'created_at'
    list_filter_submit = True

    @display(description='Level', label=True)
    def display_level(self, obj):
        return obj.level

    @display(description='Score', ordering='score', label={'high': 'success', 'mid': 'info', 'low': 'warning'})
    def display_score(self, obj):
        tier = 'high' if obj.score >= 80 else 'mid' if obj.score >= 60 else 'low'
        return tier, str(obj.score)


@admin.register(MockExam)
class MockExamAdmin(ModelAdmin):
    list_display = ['user', 'display_band', 'display_level', 'fluency', 'lexical', 'grammar', 'pronunciation', 'word_count', 'created_at']
    list_filter = ['cefr_level', 'created_at']
    search_fields = ['user__username', 'user__email']
    list_select_related = ['user']
    readonly_fields = [f.name for f in MockExam._meta.fields]
    date_hierarchy = 'created_at'
    list_filter_submit = True

    def has_add_permission(self, request):
        return False

    @display(description='Band', ordering='band', label={'high': 'success', 'mid': 'info', 'low': 'warning'})
    def display_band(self, obj):
        tier = 'high' if obj.band >= 7 else 'mid' if obj.band >= 5.5 else 'low'
        return tier, str(obj.band)

    @display(description='CEFR', label=True)
    def display_level(self, obj):
        return obj.cefr_level
