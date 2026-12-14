#!/usr/bin/env bash
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACK_PID=""
STARTED_BACKEND=0

cleanup() {
  if [ "$STARTED_BACKEND" = "1" ] && [ -n "$BACK_PID" ] && kill -0 "$BACK_PID" 2>/dev/null; then
    kill "$BACK_PID" 2>/dev/null || true
    wait "$BACK_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

if ss -ltn 2>/dev/null | grep -q ':5000 '; then
  echo "[dev] Backend already running on http://127.0.0.1:5000"
else
  if [ ! -x "$ROOT/backend/.venv/bin/python" ]; then
    echo "[dev] Backend venv not found ($ROOT/backend/.venv/bin/python)."
    echo "[dev] Run: cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements/base.txt"
    echo "[dev] Starting frontend only..."
  else
    (
      cd "$ROOT/backend"
      "$ROOT/backend/.venv/bin/python" manage.py runserver 5000 > /tmp/speakai-backend.log 2>&1
    ) &
    BACK_PID=$!
    STARTED_BACKEND=1
    echo "[dev] Backend started on http://127.0.0.1:5000 (pid $BACK_PID)"
    echo "[dev] Backend log: /tmp/speakai-backend.log"
  fi
fi

cd "$ROOT"
vite "$@"
