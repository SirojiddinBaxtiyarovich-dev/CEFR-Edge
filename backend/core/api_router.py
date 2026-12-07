"""Core API Router - central API entry point."""
from django.urls import path, include

from .views import platform_stats

urlpatterns = [
    # Public landing-page numbers
    path('stats/', platform_stats, name='platform_stats'),
    # Authentication (JWT)
    path('auth/', include('accounts.urls')),
    # AI Engine (Gemini)
    path('ai/', include('ai_engine.urls')),
    # Speaking
    path('speaking/', include('speaking.urls')),
    # Writing Evaluations
    path('evaluations/', include('evaluations.urls')),
    # Gamification, classrooms, Telegram
    path('community/', include('community.urls')),
    # Vocabulary
    path('vocabulary/', include('vocabulary.urls')),
]
