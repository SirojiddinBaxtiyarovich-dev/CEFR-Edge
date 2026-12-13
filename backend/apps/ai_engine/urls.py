"""AI Engine URL Patterns.

The trailing slash is optional: the React frontend calls /api/ai/health
without one, and APPEND_SLASH cannot redirect POST requests.
"""
from django.urls import re_path
from . import views

urlpatterns = [
    re_path(r'^health/?$', views.health_check, name='health'),
    re_path(r'^speaking/?$', views.speaking, name='speaking'),
    re_path(r'^writing/?$', views.writing, name='writing'),
    re_path(r'^grammar/?$', views.grammar_tutor, name='grammar_tutor'),
]
