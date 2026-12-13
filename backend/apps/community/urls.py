from django.urls import path

from . import views

urlpatterns = [
    path('progress/', views.my_progress, name='my_progress'),
    path('leaderboard/', views.global_leaderboard, name='leaderboard'),
    path('history/', views.my_history, name='my_history'),
    path('telegram/', views.telegram_link, name='telegram_link'),
    path('telegram/settings/', views.telegram_settings, name='telegram_settings'),
]
