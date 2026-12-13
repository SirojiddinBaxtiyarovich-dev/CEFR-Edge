from django.urls import path

from . import views

urlpatterns = [
    path('progress/', views.my_progress, name='grammar_progress'),
    path('lessons/<str:lesson_id>/open/', views.open_view, name='grammar_open'),
    path('lessons/<str:lesson_id>/practice/', views.practice_view, name='grammar_practice'),
    path('lessons/<str:lesson_id>/assessment/', views.assessment_view, name='grammar_assessment'),
]
