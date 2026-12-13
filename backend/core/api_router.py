"""Core API Router - central API entry point."""
from django.urls import path, include

from community.views import my_stats

from .views import platform_stats

urlpatterns = [
    # Public landing-page numbers
    path('stats/', platform_stats, name='platform_stats'),
    # The learner's dashboard stats keep their original URL, but are computed by the
    # community layer, which already aggregates speaking and writing data
    path('auth/stats/', my_stats, name='my_stats'),
    # Authentication (JWT)
    path('auth/', include('accounts.urls')),
    # AI Engine (Gemini)
    path('ai/', include('ai_engine.urls')),
    # Speaking
    path('speaking/', include('speaking.urls')),
    # Writing Evaluations
    path('evaluations/', include('evaluations.urls')),
    # Gamification, Telegram
    path('community/', include('community.urls')),
    # Level progression (exam-based)
    path('levels/', include('levels.urls')),
    # Grammar Academy progress
    path('grammar/', include('grammar.urls')),
    # Vocabulary
    path('vocabulary/', include('vocabulary.urls')),
]
