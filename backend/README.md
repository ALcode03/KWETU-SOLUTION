# Kwetu Solution - Backend

Express API for Kwetu Solution, a rental platform for Goma.

## Requirements
- Node.js 20 or later
- PostgreSQL 16 (a local install or Docker)

## Setup
1. From the repository root: `cp .env.example .env`, then set `DATABASE_URL` and `AUTH_API_JWT_SECRET_KEY`. The `DEV/TEST/PROD_DB_*` variables are used by `docker-compose.yml`.
2. `cd backend && npm install`
3. `npm run dev` (the backend reads `backend/.env` if present, otherwise the root `.env`).

## Check that it works
- `GET http://localhost:5000/api/health` returns `{"status":"ok","service":"kwetu-backend"}`.
- `GET http://localhost:5000/api/health/db` returns `{"status":"ok","database":"connected"}` when the database is reachable, or HTTP 503 when it is not.

## API: accounts & access (MVP)

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | — | Register with `displayName`, `email`, `password`; assigns `seeker` + `owner` roles (A-04) and returns a session token |
| `POST` | `/api/auth/login` | — | Verify credentials; returns a session token; suspended accounts are refused (BR-14) |
| `POST` | `/api/auth/logout` | Bearer | Revokes the current session |
| `GET` | `/api/auth/me` | Bearer | Returns the authenticated user |

Use `Authorization: Bearer <token>` for protected routes. Passwords are stored as salted `scrypt` hashes; sessions expire after `AUTH_SESSION_TTL_SECONDS` and can be revoked server-side.

## Scripts
- `npm run dev`: starts the server and restarts it on file changes.
- `npm start`: starts the server once.
- `npm run migrate`: applies pending SQL migrations.
- `npm test`: runs the automated tests against the test database (`TEST_DB_*` in the root `.env`).

## Docker

From the **repository root** (where `docker-compose.yml` and `.env` live):

```sh
docker compose up --build
```

This starts:
- dev, test and prod PostgreSQL 16 containers;
- pgAdmin on `PGADMIN_PORT` from the root `.env`;
- the backend on `PORT` from the root `.env` (default `5000`).

The backend image is built from `backend/Dockerfile`. It waits for the dev database to become healthy, runs `npm run migrate`, then starts the API. Compose provides defaults for all database variables, so even a minimal `.env` containing only `PORT` and `DATABASE_URL` works. Override values in the root `.env` to use different credentials or ports.

> If a password contains URL-reserved characters such as `@`, `:` or `/`, URL-encode it in the root `.env` before Compose builds `DATABASE_URL`.

## Structure
- `src/server.js`: HTTP server and graceful shutdown.
- `src/app.js`: Express app, middleware wiring and routes.
- `src/config.js`: reads and checks the environment variables.
- `src/db.js`: PostgreSQL connection pool and query helpers.
- `src/auth.js`: password hashing and session management.
- `src/middleware/auth.js`: `authenticate` and `requireRole` guards.
- `src/routes/auth.js`: registration, login, logout, current user.
- `src/errors.js`, `src/validation.js`: error handling and input validation.
- `migrations/`: versioned SQL migrations.
- `test/`: automated tests.
- `Dockerfile`: backend container image.
- `docker-entrypoint.sh`: runs migrations, then starts the API.