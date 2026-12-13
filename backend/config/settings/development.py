"""Development settings - inherit from base."""
from .base import *

# Development specific overrides
DEBUG = True

# Use SQLite for development
DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': BASE_DIR / 'db.sqlite3',
        # Write transactions take the lock up front and wait for it, instead of failing with
        # "database is locked" when two requests (e.g. React StrictMode's double effect)
        # read and then write at the same time
        'OPTIONS': {'transaction_mode': 'IMMEDIATE', 'timeout': 20},
    }
}

# Add Django Debug Toolbar if installed
try:
    import debug_toolbar  # noqa: F401
    INSTALLED_APPS += ['debug_toolbar']
    MIDDLEWARE += ['debug_toolbar.middleware.DebugToolbarMiddleware']
    INTERNAL_IPS = ['127.0.0.1', '10.0.2.2']
except ImportError:
    pass

# Use console email backend
EMAIL_BACKEND = 'django.core.mail.backends.console.EmailBackend'