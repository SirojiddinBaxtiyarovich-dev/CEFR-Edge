"""
Django settings for config project.
Environment-based configuration - never hardcode secrets.
"""

import os
import sys
from pathlib import Path
from datetime import timedelta

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent.parent

# Apps live in backend/apps/ but are referenced by bare name ('accounts', ...)
sys.path.insert(0, str(BASE_DIR / 'apps'))

# Load backend/.env (GEMINI_API_KEY etc.)
try:
    from dotenv import load_dotenv
    load_dotenv(BASE_DIR / '.env')
except ImportError:
    pass

# Security
SECRET_KEY = os.environ.get('SECRET_KEY', 'django-insecure-dev-key-change-me-in-production')
DEBUG = os.environ.get('DEBUG', 'True').lower() == 'true'
ALLOWED_HOSTS = os.environ.get('ALLOWED_HOSTS', 'localhost,127.0.0.1').split(',')

# Application definition
INSTALLED_APPS = [
    # Admin theme - must come before django.contrib.admin
    'unfold',
    'unfold.contrib.filters',
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    # REST Framework
    'rest_framework',
    'rest_framework_simplejwt.token_blacklist',
    'drf_spectacular',
    # CORS
    'corsheaders',
    # Custom apps
    'accounts',
    'speaking',
    'ai_engine',
    'evaluations',
    'vocabulary',
    'community',
    'levels',
    'grammar',
]

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

# Database
DATABASES = {
    'default': {
        'ENGINE': os.environ.get('DB_ENGINE', 'django.db.backends.sqlite3'),
        'NAME': os.environ.get('DB_NAME') or BASE_DIR / 'db.sqlite3',
        'USER': os.environ.get('DB_USER', ''),
        'PASSWORD': os.environ.get('DB_PASSWORD', ''),
        'HOST': os.environ.get('DB_HOST', 'localhost'),
        'PORT': os.environ.get('DB_PORT', ''),
    }
}

# Password validation
AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]

# Internationalization
LANGUAGE_CODE = 'en-us'
TIME_ZONE = os.environ.get('TIME_ZONE', 'Asia/Tashkent')
USE_I18N = True
USE_TZ = True

# Static files (CSS, JavaScript, Images)
STATIC_URL = 'static/'

# Default primary key field type
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# Custom User Model
AUTH_USER_MODEL = 'accounts.User'

# REST Framework
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework_simplejwt.authentication.JWTAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
    'DEFAULT_SCHEMA_CLASS': 'drf_spectacular.openapi.AutoSchema',
    'DEFAULT_THROTTLE_RATES': {
        'auth': '20/min',
        # Every call spends shared Gemini quota (see ai_engine/throttles.py)
        'ai_anon': os.environ.get('AI_ANON_RATE', '10/min'),
        'ai_user': os.environ.get('AI_USER_RATE', '30/min'),
        # Each mock exam evaluation is one large Gemini request
        'mock_exam': '10/hour',
        'level_exam': os.environ.get('LEVEL_EXAM_START_RATE', '30/hour'),
        # Writing / Speaking grading is one large Gemini request each
        'level_grade': os.environ.get('LEVEL_GRADE_RATE', '30/hour'),
        # Grammar answer checking (see grammar/throttles.py)
        'grammar_check_anon': os.environ.get('GRAMMAR_CHECK_ANON_RATE', '120/min'),
        'grammar_check_user': os.environ.get('GRAMMAR_CHECK_USER_RATE', '120/min'),
        'grammar_assessment_anon': os.environ.get('GRAMMAR_ASSESSMENT_ANON_RATE', '30/hour'),
        'grammar_assessment_user': os.environ.get('GRAMMAR_ASSESSMENT_USER_RATE', '30/hour'),
    },
}

# Simple JWT
SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=5),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=1),
    'ROTATE_REFRESH_TOKENS': True,
    'BLACKLIST_AFTER_ROTATION': True,
    'UPDATE_LAST_LOGIN': True,
    'ALGORITHM': 'HS256',
    'SIGNING_KEY': SECRET_KEY,
    'AUTH_HEADER_TYPES': ('Bearer',),
}

# CORS
CORS_ALLOWED_ORIGINS = os.environ.get(
    'CORS_ALLOWED_ORIGINS',
    'http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173,http://127.0.0.1:5174,http://localhost:3000'
).split(',')
CORS_ALLOW_CREDENTIALS = True

# Where "View site" in the admin and other links point to
FRONTEND_URL = os.environ.get('FRONTEND_URL', 'http://localhost:5173/')

# Admin panel (django-unfold)
from django.urls import reverse_lazy  # noqa: E402

UNFOLD = {
    'SITE_TITLE': 'CEFR Edge Admin',
    'SITE_HEADER': 'CEFR Edge',
    'SITE_SUBHEADER': 'Admin panel',
    'SITE_SYMBOL': 'record_voice_over',
    'SITE_URL': FRONTEND_URL,
    'SHOW_HISTORY': True,
    'SHOW_VIEW_ON_SITE': False,
    'DASHBOARD_CALLBACK': 'core.dashboard.dashboard_callback',
    'COLORS': {
        # Matches the CEFR Edge logo blue
        'primary': {
            '50': '#ecf6ff',
            '100': '#d6ebff',
            '200': '#aed7ff',
            '300': '#78bbff',
            '400': '#3494fc',
            '500': '#1278f5',
            '600': '#0c5ede',
            '700': '#0a48b2',
            '800': '#0c3888',
            '900': '#0e2c68',
            '950': '#081a40',
        },
    },
    'SIDEBAR': {
        'show_search': True,
        'show_all_applications': False,
        'navigation': [
            {
                'title': 'Overview',
                'items': [
                    {'title': 'Dashboard', 'icon': 'dashboard', 'link': reverse_lazy('admin:index')},
                ],
            },
            {
                'title': 'Learning',
                'items': [
                    {'title': 'Speaking sessions', 'icon': 'record_voice_over', 'link': reverse_lazy('admin:speaking_speakingsession_changelist')},
                    {'title': 'Mock exams', 'icon': 'workspace_premium', 'link': reverse_lazy('admin:speaking_mockexam_changelist')},
                    {'title': 'Writing evaluations', 'icon': 'edit_note', 'link': reverse_lazy('admin:evaluations_writingevaluation_changelist')},
                    {'title': 'Vocabulary progress', 'icon': 'translate', 'link': reverse_lazy('admin:vocabulary_vocabularyprogress_changelist')},
                ],
            },
            {
                'title': 'Community',
                'items': [
                    {'title': 'Telegram bot', 'icon': 'send', 'link': reverse_lazy('admin:community_telegramchat_changelist')},
                ],
            },
            {
                'title': 'AI',
                'items': [
                    {'title': 'Gemini API kalitlar', 'icon': 'key', 'link': reverse_lazy('admin:ai_engine_geminiapikey_changelist')},
                    {'title': 'AI sozlamalari', 'icon': 'tune', 'link': reverse_lazy('admin:ai_engine_aisettings_changelist')},
                ],
            },
            {
                'title': 'Users & access',
                'items': [
                    {'title': 'Users', 'icon': 'group', 'link': reverse_lazy('admin:accounts_user_changelist')},
                    {'title': 'Groups', 'icon': 'shield_person', 'link': reverse_lazy('admin:auth_group_changelist')},
                    {'title': 'Revoked tokens', 'icon': 'key_off', 'link': reverse_lazy('admin:token_blacklist_blacklistedtoken_changelist')},
                ],
            },
        ],
    },
}

# Gemini AI
GEMINI_API_KEY = os.environ.get('GEMINI_API_KEY', '')
GEMINI_MODEL = os.environ.get('GEMINI_MODEL', 'gemini-3.8-flash')

# Logging
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'handlers': {
        'console': {
            'class': 'logging.StreamHandler',
        },
    },
    'loggers': {
        'django': {
            'handlers': ['console'],
            'level': os.environ.get('DJANGO_LOG_LEVEL', 'INFO'),
        },
    },
}

# Level progression (see apps/levels/config.py). To leave a level a learner must pass ALL FOUR
# skills of the mock exam. Listening/Reading thresholds are the minimum correct answers out of
# questions_per_exam; Writing/Speaking thresholds are rubric scores out of 100. One value per level
# transition: "15,17,20,23,26" means 15/35 to leave A1, 17/35 to leave A2, and so on.
_LEVEL_MARKS = [int(x) for x in os.environ.get('LEVEL_PASS_MARKS', '15,17,20,23,26').split(',') if x.strip()]
# Writing/Speaking default to one value per level transition too, so a shorter LEVEL_PASS_MARKS still works
_LEVEL_DEFAULT_RUBRIC = ','.join(str(40 + 5 * i) for i in range(len(_LEVEL_MARKS)))
LEVEL_PROGRESSION = {
    'pass_marks': _LEVEL_MARKS,
    'writing_marks': [int(x) for x in os.environ.get('LEVEL_WRITING_MARKS', _LEVEL_DEFAULT_RUBRIC).split(',') if x.strip()],
    'speaking_marks': [int(x) for x in os.environ.get('LEVEL_SPEAKING_MARKS', _LEVEL_DEFAULT_RUBRIC).split(',') if x.strip()],
    'labels': [x.strip() for x in os.environ.get('LEVEL_LABELS', ','.join(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'][:len(_LEVEL_MARKS) + 1])).split(',') if x.strip()],
    'questions_per_exam': int(os.environ.get('LEVEL_QUESTIONS_PER_EXAM', '35')),
    'grace_seconds': int(os.environ.get('LEVEL_EXAM_GRACE_SECONDS', '120')),
}

# Where the mock exam lives (questions, answer key, images and Listening audio). Defaults to
# apps/levels/mock_content; set it to keep the large audio files outside the repository.
if os.environ.get('LEVEL_MOCK_CONTENT_DIR'):
    LEVEL_MOCK_CONTENT_DIR = os.environ['LEVEL_MOCK_CONTENT_DIR']

# Learner recordings of the Speaking mock section (private: never served publicly)
MEDIA_ROOT = Path(os.environ.get('MEDIA_ROOT', BASE_DIR / 'media'))
