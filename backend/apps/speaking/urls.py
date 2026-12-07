"""Speaking URL Patterns."""
from django.urls import path
from . import views

urlpatterns = [
    path('submit/', views.submit_speaking, name='submit_speaking'),
    path('mock/questions/', views.mock_questions, name='mock_questions'),
    path('mock/evaluate/', views.mock_evaluate, name='mock_evaluate'),
    path('mock/history/', views.mock_history, name='mock_history'),
]