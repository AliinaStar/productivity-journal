# Litopys — productivity journal (com.litopys.app)

Published Android app: users log daily notes and scores per goal; the backend writes AI progress
reports (week / month / year). **Real users in production** — treat every change as a release.

## Stack
- Mobile: React Native 0.81 + Expo SDK 54 (Expo Router), local-first SQLite (`expo-sqlite`), i18n en/uk.
- Backend: Python 3.11, FastAPI, SQLAlchemy async + Alembic, PostgreSQL 17 + pgvector,
  LangGraph RAG pipeline on OpenAI, embeddings `gte-multilingual-base`, APScheduler, Resend (OTP), Langfuse.
- npm workspaces monorepo: `packages/frontend` (`@litopys/mobile`), `packages/backend`, `packages/shared`.

## Layout
- `packages/backend/src/`
  - `routes/` — auth, goals, entries, reports, users, feedback, health
  - `rag/` — retrieval, LangGraph `pipeline.py` + `nodes/`, `prompts/`, `scheduler.py` (report cron), `schemas.py`
  - `core/` — settings, security, periods, push notifications, rate limit, observability (Langfuse)
  - `db/` — models, session; migrations in `packages/backend/alembic/versions/`
- `packages/backend/tests/` — pytest (needs Postgres with pgvector)
- `packages/backend/notebooks/` — RAG experiments/evaluation; not shipped
- `packages/frontend/`
  - `app/` — screens (login, onboarding, goals, goal/, summary/, settings, feedback, tour)
  - `db/` — SQLite schema (`schema.ts` → `migrateDb`), queries, `sync.ts`
  - `hooks/` (useSync), `api-client/`, `components/`, `utils/`, `i18n/locales/{en,uk}.json`
  - `__tests__/` — jest
- `docs/` — public privacy / deletion pages (GitHub Pages). Legal text: change only when the task says so.

## Run & check
- Backend: `cd packages/backend && uv sync`
  - tests: `uv run pytest -q` — needs Postgres + pgvector at `TEST_POSTGRES_HOST`/`PORT`
    (default `localhost:5433`). If no database is available in your environment, say so in the PR
    and list which tests you could not run; do not skip writing tests.
- Frontend: `cd packages/frontend && npm install`
  - tests: `npx jest`; types: `npx tsc --noEmit`; lint: `npx expo lint`.
- Local dev (for humans): see `README.md` (Docker Compose for the API, `npx expo start` for the app).

## Deploy — what a merge to `main` does
- A push to `main` touching `packages/backend/**` runs the backend tests in CI and, if they pass,
  **deploys the backend to the production server automatically** (pre-deploy DB backup, then
  rebuild; `start.sh` runs `alembic upgrade head` on boot).
- CI tests run only on `main`, not on PRs — so run the tests yourself before opening a PR.
- The mobile app ships through EAS builds / updates (channels in `eas.json`). Agents never run
  `eas build`, `eas submit` or `eas update`.

## Rules
- Migrations: backward-compatible and non-destructive (add columns/tables, nullable or defaulted).
  Never drop or rewrite user data unless the task explicitly says so.
- Local SQLite schema (`db/schema.ts`): users already have data on their phones — only additive
  changes that `migrateDb` can apply in place.
- Every user-facing string goes through i18n and is added to **both** `en.json` and `uk.json`.
- Sync is local-first: the app must keep working offline; don't make screens depend on the API being up.
- Report prompts/pipeline changes: keep Langfuse trace names meaningful (one trace per report).
- Never commit `.env*`, API keys, user data, or production database dumps.
- Don't change CI, deploy scripts, `eas.json`, app identifiers or store metadata unless the task says so.
