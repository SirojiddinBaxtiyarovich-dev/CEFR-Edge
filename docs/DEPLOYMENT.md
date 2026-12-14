# Deployment

| Part | Where | URL |
|---|---|---|
| The site (React) | GitHub Pages, `.github/workflows/pages.yml` | `https://sirojiddinbaxtiyarovich-dev.github.io/CEFR-Edge/` |
| The API and admin (Django) | Render, `render.yaml` (service `cefr-edge-api`) | `https://cefr-edge-api.onrender.com` |
| PostgreSQL | Render (`cefr-edge-db`) | internal |

## The site: GitHub Pages

Every push to `main` lints, type-checks, builds and publishes the site. Pages serves it under
`/<repository>/`, which the workflow passes to the build as `VITE_BASE`.

Until the repository variable `VITE_BACKEND_URL` is set, the site is built pointing at
`http://localhost:5000` and visitors only see the demo mode (and no grammar exercises: their
answers are on the server).

## The API: Render

1. Sign in to Render with GitHub and give it access to the `CEFR-Edge` repository.
2. **New > Blueprint**, choose the repository and the `main` branch.
3. Render asks for `GEMINI_API_KEY`. Paste a key, or leave it empty and add keys later in the
   admin (Gemini API kalitlar).
4. Apply. Render creates the database and the API with `DATABASE_URL` and a generated
   `SECRET_KEY`. `FRONTEND_HOST` (in `render.yaml`) lets the Pages site through CORS.
5. Create an admin user: open `cefr-edge-api` > **Shell** and run
   `python manage.py createsuperuser`. The admin is at `https://<api host>/admin/`.
6. Connect the site to it: on GitHub, **Settings > Secrets and variables > Actions >
   Variables**, add `VITE_BACKEND_URL` = the API's address (e.g.
   `https://cefr-edge-api.onrender.com`), then re-run the Pages workflow (or push to `main`).

Every push to `main` redeploys both. Migrations run when the API starts, and they also seed
the Grammar Academy exercises into an empty database.

## Free plan limits

- The API **sleeps after 15 minutes** without requests; the next visit waits about a minute.
- The free PostgreSQL database **expires after 30 days** unless upgraded. For a database that
  stays free, create one on [Neon](https://neon.tech) and put its connection string in the
  API's `DATABASE_URL` instead.
- The disk is not kept between deploys: recorded Speaking answers (`MEDIA_ROOT`) and
  Listening audio placed on the server are lost on each deploy. Keep them in external
  storage or on a paid Render disk.
- The Telegram bot (`python manage.py run_telegram_bot`) needs an always-on worker, which is
  not free on Render.

## Other variables (optional)

| Variable | Notes |
|---|---|
| `ALLOWED_HOSTS` | extra host names, comma separated (Render's own host is added automatically) |
| `CORS_ALLOWED_ORIGINS` | extra frontend origins, e.g. a custom domain (origin only: no path) |
| `FRONTEND_URL` | the admin's "view site" link (defaults to the site's address) |
| `SECURE_SSL_REDIRECT` | set `False` only if a proxy already redirects to HTTPS |

Outside Render the API reads the database from `DATABASE_URL` or the `DB_*` variables, and
the site's address from `FRONTEND_HOST` or `CORS_ALLOWED_ORIGINS`. Build the site with
`VITE_BACKEND_URL` set to the API's address, and `VITE_BASE` when it is served from a
sub-path.
