# Deployment

Everything runs on [Render](https://render.com), described by `render.yaml` (a Render Blueprint):

| Service | What | URL |
|---|---|---|
| `cefr-edge` | the React site (static) | `https://cefr-edge.onrender.com` |
| `cefr-edge-api` | the Django API and admin | `https://cefr-edge-api.onrender.com` |
| `cefr-edge-db` | PostgreSQL | internal |

Render may add a suffix to a name that is already taken; the services find each other by
name, so nothing needs changing when it does.

## First deploy

1. Sign in to Render with GitHub and give it access to the `CEFR-Edge` repository (it is
   private; Render works with private repositories).
2. **New > Blueprint**, choose the repository and the branch to deploy (`main`).
3. Render asks for `GEMINI_API_KEY`. Paste a key, or leave it empty and add keys later in the
   admin (Gemini API kalitlar).
4. Apply. Render creates the database, builds both services and wires them together:
   `DATABASE_URL`, `SECRET_KEY` (generated), the API's address for the site
   (`VITE_BACKEND_URL`) and the site's address for the API (`FRONTEND_HOST`, which allows it
   through CORS).
5. Create an admin user: open `cefr-edge-api` > **Shell** and run
   `python manage.py createsuperuser`. The admin is at `https://<api host>/admin/`.

Every push to the deployed branch redeploys. Migrations run when the API starts, and they
also seed the Grammar Academy exercises into an empty database.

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
| `CORS_ALLOWED_ORIGINS` | extra frontend origins, e.g. a custom domain |
| `FRONTEND_URL` | the admin's "view site" link (defaults to the site's address) |
| `SECURE_SSL_REDIRECT` | set `False` only if a proxy already redirects to HTTPS |

Outside Render the API reads the database from `DATABASE_URL` or the `DB_*` variables, and
the site's address from `FRONTEND_HOST` or `CORS_ALLOWED_ORIGINS`. Build the site with
`VITE_BACKEND_URL` set to the API's address, and `VITE_BASE` when it is served from a
sub-path.
