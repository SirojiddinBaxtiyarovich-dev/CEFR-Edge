from django.urls import path

from . import views

urlpatterns = [
    path('me/', views.my_level, name='level_me'),
    # Four-skill mock exam
    path('mock/start/', views.start_mock, name='level_mock_start'),
    path('mock/skills/<str:skill>/start/', views.start_skill_view, name='level_skill_start'),
    path('mock/skills/<str:skill>/submit/', views.submit_skill_view, name='level_skill_submit'),
    path('mock/skills/<str:skill>/regrade/', views.regrade_skill_view, name='level_skill_regrade'),
    path('mock/results/<int:result_id>/', views.result_detail, name='level_result'),
    path('mock/audio/<str:part>/', views.mock_audio, name='level_mock_audio'),
    path('mock/image/<str:name>/', views.mock_image, name='level_mock_image'),
]
