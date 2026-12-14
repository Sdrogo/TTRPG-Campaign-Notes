---
name: run-dev-stack
description: Start (and stop) this project's backend and frontend locally against the DEV environment, never production, for a browser check, a QA walk-through or a design prototype. Use before any `uvicorn`, `npm run dev`, `vite` or `alembic` command in this repository, and when the app shows "every request fails" locally.
---

# Run the dev stack

On the product owner's machine **`backend/.env` and `frontend/.env` hold
production values** (`context/architecture.md` -> Local env files). A plain
`uvicorn` or `npm run dev` reaches production. Always load the dev files.

## Start

The dev environment is Postgres and Garage in Docker on this machine
(`deploy/dev/compose.yaml`, same images as production), set up once by
`bash deploy/dev/setup.sh` (which also brings them back up and migrates).

Backend: **always through `deploy/dev/with-dev-env.sh`**, from the repo root:

```bash
bash deploy/dev/setup.sh              # Docker Desktop running; idempotent
bash deploy/dev/with-dev-env.sh api   # uvicorn on :8000 with backend/.env.dev only
```

- The wrapper runs from `deploy/dev/.run`, a folder with no `.env`, so
  `app/config.py` never reads `backend/.env` (production). Exporting
  `.env.dev` by hand is **not** enough: any key it leaves out would fall
  back to production.
- `with-dev-env.sh migrate` is `alembic upgrade head` on the dev database;
  `with-dev-env.sh python ...` runs any script with the same settings.
- Sign-in works only once `backend/.env.dev` has a provider's
  `*_CLIENT_ID` / `*_CLIENT_SECRET` registered for
  `http://localhost:8000/auth/<provider>/callback`; the product owner fills
  those in. Without them, use the Demo (below) for UI checks.
- `docker compose -f deploy/dev/compose.yaml down` stops Postgres and
  Garage and keeps the data; `down -v` wipes it (ask first).
- An import error (`No module named ...`) means the venv is behind
  `pyproject.toml`: `pip install -e ".[dev]"` in `backend/`. A Vite
  "could not be resolved" means `npm ci` in `frontend/`.

Frontend (from `frontend/`):

```bash
npx vite --mode dev --port 5173 --strictPort
```

- `--mode dev` reads `.env.dev`. `npm run dev` runs mode `development`,
  which reads `.env.development`, so it would fall back to production
  values.
- `--strictPort`: the backend's CORS list allows only
  `http://localhost:5173`. If 5173 is taken, Vite would move to 5174 and
  every API call would fail with a CORS error. Fail instead, and find who
  holds the port.
- Vite always loads `frontend/.env` too, with `.env.dev` on top:
  `frontend/.env.dev` must set every key the app reads (today only
  `VITE_API_BASE_URL`). If something looks like real data, stop and check
  which API the page calls.
- Run both in the background and wait for `GET http://localhost:8000/health`
  and for the Vite "ready" line before opening the browser.
- No dev database, or only a UI to look at? The **Demo** works with no
  backend at all: open `http://localhost:5173`, choose the Demo, and the
  sample Room runs in the browser (`frontend/src/lib/demo/`).

## Never

- Run `alembic`, the full `pytest`, or a script that writes with `.env`
  loaded. Tests use the local test database (`backend/tests/conftest.py`);
  migrations against a live database go to **staging** only, and only when
  the ticket says so.
- Edit, copy over or repoint any `.env*` file.

## Stop (every time)

On Windows stopping the background task kills only the wrapper; the child
`node` (Vite) or `python` (uvicorn) keeps the port, and the product owner's
own dev server then lands on 5174. After the check, from PowerShell:

```powershell
Get-NetTCPConnection -LocalPort 5173,8000 -State Listen -ErrorAction SilentlyContinue | Select-Object LocalPort, OwningProcess
Stop-Process -Id <pid> -Confirm:$false
```

Stop only the processes you started (check the PID against the one you
launched). Then confirm the ports are free.
