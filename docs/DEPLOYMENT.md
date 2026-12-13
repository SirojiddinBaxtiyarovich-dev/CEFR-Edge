# Deployment

The frontend is a static site (GitHub Pages); the backend is a Django app you host yourself. They are
deployed separately and talk over HTTPS.

## 1. Backend

Use any host that runs Python (a VPS, Render, Railway, Fly.io ...).

```bash
pip install -r backend/requirements/production.txt     # adds gunicorn and PostgreSQL support
cd backend
DJANGO_SETTINGS_MODULE=config.settings.production python manage.py migrate
DJANGO_SETTINGS_MODULE=config.settings.production python manage.py collectstatic --noinput
gunicorn config.wsgi --bind 0.0.0.0:8000
```

Required environment variables (production settings refuse to start without a real `SECRET_KEY`):

| Variable | Example | Notes |
|---|---|---|
| `SECRET_KEY` | long random string | never reuse the development default |
| `ALLOWED_HOSTS` | `api.example.com` | comma separated |
| `CORS_ALLOWED_ORIGINS` | `https://<user>.github.io` | the frontend origin, no path, no trailing slash |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT` | | PostgreSQL |
| `GEMINI_API_KEY` | | or add keys later in the admin panel |
| `FRONTEND_URL` | `https://<user>.github.io/Speak-AI/` | used by the admin "view site" link |

Also set `SECURE_SSL_REDIRECT=False` only if your proxy already redirects to HTTPS. Serve the backend over
HTTPS: browsers block an HTTPS site from calling an HTTP API.

## 2. Frontend (GitHub Pages)

1. In the repository go to Settings > Secrets and variables > Actions > Variables and add
   `VITE_BACKEND_URL` = your backend URL, for example `https://api.example.com`.
2. Push to `main`. `.github/workflows/pages.yml` lints, type-checks, builds and publishes `dist/`.

If `VITE_BACKEND_URL` is missing the workflow prints a warning and the site is built pointing at
`http://localhost:5000`, so visitors only see the demo mode.

## 3. After the first deploy

- Create an admin user: `python manage.py createsuperuser`, then open `/admin/`.
- Add extra Gemini keys under "Gemini API kalitlar" for more free-tier capacity.
- Run `python manage.py check --deploy` and fix anything it lists.
