from django.urls import path

from . import views

urlpatterns = [
    path('progress/', views.my_progress, name='my_progress'),
    path('leaderboard/', views.global_leaderboard, name='leaderboard'),
    path('history/', views.my_history, name='my_history'),
    path('classes/', views.classes, name='classes'),
    path('classes/join/', views.join_class, name='join_class'),
    path('classes/<int:pk>/', views.class_detail, name='class_detail'),
    path('classes/<int:pk>/remove/', views.remove_student, name='remove_student'),
    path('classes/<int:pk>/assignments/', views.create_assignment, name='create_assignment'),
    path('classes/<int:pk>/assignments/<int:assignment_id>/', views.delete_assignment, name='delete_assignment'),
    path('telegram/', views.telegram_link, name='telegram_link'),
    path('telegram/settings/', views.telegram_settings, name='telegram_settings'),
]
