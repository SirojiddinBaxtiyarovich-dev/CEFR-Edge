"""Production settings - inherit from base.

Works on any host; on Render (see render.yaml) the database, host name and frontend address
come from the platform: DATABASE_URL, RENDER_EXTERNAL_HOSTNAME and FRONTEND_HOST.
"""
from urllib.parse import unquote, urlparse

from .base import *

# Production overrides
DEBUG = False

if SECRET_KEY.startswith('django-insecure'):
    raise RuntimeError('Set the SECRET_KEY environment variable in production')

# PostgreSQL: one DATABASE_URL (postgresql://user:password@host:port/name), or the DB_* variables
_db_url = os.environ.get('DATABASE_URL')
if _db_url:
    _u = urlparse(_db_url)
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.postgresql',
            'NAME': unquote(_u.path.lstrip('/')),
            'USER': unquote(_u.username or ''),
            'PASSWORD': unquote(_u.password or ''),
            'HOST': _u.hostname or '',
            'PORT': str(_u.port or 5432),
            'CONN_MAX_AGE': 60,
        }
    }
else:
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.postgresql',
            'NAME': os.environ.get('DB_NAME', 'speakuz_ai'),
            'USER': os.environ.get('DB_USER', ''),
            'PASSWORD': os.environ.get('DB_PASSWORD', ''),
            'HOST': os.environ.get('DB_HOST', 'localhost'),
            'PORT': os.environ.get('DB_PORT', '5432'),
        }
    }

# Security headers for production
SECURE_BROWSER_XSS_FILTER = True
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_SECONDS = 31536000
SECURE_REDIRECT_EXEMPT = []
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_HSTS_PRELOAD = True

# Allowed hosts for production (Render tells the app its own host name)
ALLOWED_HOSTS = [h for h in os.environ.get('ALLOWED_HOSTS', '').split(',') if h]
_render_host = os.environ.get('RENDER_EXTERNAL_HOSTNAME')
if _render_host:
    ALLOWED_HOSTS.append(_render_host)
CSRF_TRUSTED_ORIGINS = [f'https://{h}' for h in ALLOWED_HOSTS if h and not h.startswith('.')]

# The frontend's host name (e.g. cefr-edge.onrender.com): allowed to call the API
_frontend_host = os.environ.get('FRONTEND_HOST')
if _frontend_host:
    CORS_ALLOWED_ORIGINS = [*[o for o in os.environ.get('CORS_ALLOWED_ORIGINS', '').split(',') if o], f'https://{_frontend_host}']
    FRONTEND_URL = os.environ.get('FRONTEND_URL', f'https://{_frontend_host}/')
else:
    CORS_ALLOWED_ORIGINS = [o for o in os.environ.get('CORS_ALLOWED_ORIGINS', '').split(',') if o]

# Static files (the admin's CSS and JS) are served by the app itself through WhiteNoise
STATIC_ROOT = BASE_DIR / 'staticfiles'
MIDDLEWARE.insert(MIDDLEWARE.index('django.middleware.security.SecurityMiddleware') + 1, 'whitenoise.middleware.WhiteNoiseMiddleware')
STORAGES = {
    'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
    'staticfiles': {'BACKEND': 'whitenoise.storage.CompressedManifestStaticFilesStorage'},
}

# Behind a TLS-terminating proxy
SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
SECURE_SSL_REDIRECT = os.environ.get('SECURE_SSL_REDIRECT', 'True').lower() == 'true'