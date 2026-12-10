# CEFR Edge

An English-learning platform for students in Uzbekistan: an AI speaking tutor, writing checker,
pronunciation lab, IELTS-style speaking mock exam, and a **level path** driven by a real
four-skill CEFR mock exam (Listening, Reading, Writing, Speaking): pass all four to unlock the next level.

| Part | Stack | Folder |
|---|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind | `src/` |
| Backend | Django 5/6, Django REST Framework, JWT, Gemini | `backend/` |
| End-to-end tests | Playwright (system Chrome) | `e2e/` |

## Run it locally

```bash
# 1. Backend (http://localhost:5000)
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements/base.txt
cp .env.example .env            # add your GEMINI_API_KEY (optional: without it the app runs in demo mode)
.venv/bin/python manage.py migrate
.venv/bin/python manage.py createsuperuser   # for the admin panel at /admin/
.venv/bin/python manage.py runserver 5000

# 2. Frontend (http://localhost:5173/Speak-AI/)
npm install
cp .env.example .env            # VITE_BACKEND_URL defaults to http://localhost:5000
npm run dev
```

The backend must also allow the frontend's origin: `CORS_ALLOWED_ORIGINS` already includes ports 5173 and 5174.

## Tests and checks

```bash
npm run lint && npm run typecheck && npm run build   # frontend
npm run test:api                                     # backend (Django tests)
npm run test:e2e                                     # browser tests; the backend must be running on :5000
```

CI (`.github/workflows/ci.yml`) runs all of these on every pull request.

## Project layout

```
src/                 React app: pages/ (screens), components/, services/ (API clients), context/, hooks/, types/
backend/
  config/            Django settings (base / development / production), urls, wsgi
  core/              API router, public stats, admin dashboard
  apps/accounts      users, JWT auth, profile
  apps/ai_engine     Gemini service, key rotation, rate limits
  apps/speaking      speaking tutor + IELTS-style mock exam
  apps/evaluations   writing evaluation
  apps/levels        level progression through the four-skill mock exam (content, marking, per-skill rules)
  apps/community     XP, streaks, leaderboard, classes, Telegram bot
  apps/vocabulary    vocabulary progress
Backend layering (enforced by `apps/accounts/test_architecture.py`): `accounts` and `ai_engine` import no other app;
practice apps (`speaking`, `evaluations`, `vocabulary`) build on them; `community` and `levels` aggregate on top.

e2e/                 Playwright tests (user journey, responsive layout, level progression)
docs/                Deployment guide and the Django migration notes
```

## Configuration

All backend settings come from environment variables (see `backend/.env.example`). The most useful ones:

- `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`: AI provider. More keys can be added in the admin panel.
- `AI_ANON_RATE`, `AI_USER_RATE`: rate limits on AI endpoints (default 10/min per IP, 30/min per user).
- `LEVEL_PASS_MARKS`: Listening and Reading marks needed to leave each level, e.g. `15,17,20,23,26` (out of 35).
- `LEVEL_WRITING_MARKS` / `LEVEL_SPEAKING_MARKS`: Writing and Speaking rubric scores (out of 100) needed to leave each level, e.g. `40,45,50,55,60`.
- `LEVEL_LABELS`: level names, `A1,A2,B1,B2,C1,C2` (one more than the number of marks).
- `LEVEL_MOCK_CONTENT_DIR`: where the mock exam files live (default `backend/apps/levels/mock_content`).
- `CORS_ALLOWED_ORIGINS`, `ALLOWED_HOSTS`, `SECRET_KEY`, `DEBUG`: see `docs/DEPLOYMENT.md`.

Level and AI scores are practice feedback only. They are not official CEFR results.


## The level mock exam

To leave a level a learner must pass **all four skills**; a high total cannot make up for a weak skill.
Listening and Reading are marked automatically against the answer key; Writing is marked by AI against CEFR
criteria (task, coherence, vocabulary, grammar) and Speaking is marked by AI from the learner's recordings
(recordings are transcribed, then graded with the same CEFR rubric). Every skill result is saved with its score,
CEFR band, mistakes and feedback; failed skills can be retaken on their own, passed skills are kept, and the
server alone unlocks the next level.

The exam is the real *Successors Mock 8* (35 Listening + 35 Reading questions, 3 Writing tasks, 8 Speaking
tasks). Its source PDF, answer key, model answers and pictures are in `backend/apps/levels/mock_content/successors-mock-8/`
(see `source/`, `answer_key.json`, `model_answers.json`, `exam.json`). **The Listening recordings are not included**:
add `part1.mp3` ... `part6.mp3` to that folder's `audio/` directory (see `audio/README.md`); until then Listening
reports "audio not available". Correct answers and model answers are shown to the learner only after a skill is passed.
