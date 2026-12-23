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

## API: listings, browsing & photos (MVP)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/property-types` | — | Fixed property types from the seeded list (BR-02) |
| `GET` | `/api/neighborhoods` | — | Known neighborhoods |
| `GET` | `/api/listings` | — | Published listings from active owners (BR-06/14); filters: `propertyType`, `availability`, `neighborhood`, `offer=daily\|long_stay` (FR-14/15/18) |
| `GET` | `/api/listings/:id` | — (owner/admin for unpublished) | Listing details with photos and owner display name (FR-19, BR-12) |
| `GET` | `/api/owner/listings` | Bearer (`owner`) | Own listings with publication status, availability and `unreadMessageCount` (FR-13) |
| `POST` | `/api/listings` | Bearer (`owner`) | Create a published listing; multipart form with `photos` + text fields (FR-07/08/09) |
| `PUT` | `/api/listings/:id` | Bearer (`owner` or `admin`) | Edit own listing; optional new `photos` and `removePhotoIds` (FR-10, BR-01) |
| `PATCH` | `/api/listings/:id/availability` | Bearer (`owner` or `admin`) | Set `availability` to `available` or `taken` (FR-11, BR-07) |
| `DELETE` | `/api/listings/:id` | Bearer (`owner` or `admin`) | Archives the listing (publication status `archived`) so conversations stay readable |
| `GET` | `/uploads/:filename` | — | Serves listing photos with `nosniff` |

Create/edit form fields: `neighborhood` (string), `propertyType` (name from the fixed list) or `propertyTypeId`, `dailyPriceUsd` (optional positive number, max 2 decimals), `acceptsLongStay` (`true`/`false`), `description` (optional, max 2000 chars), `photos` (1–6 JPEG/PNG/WebP images, max 5 MB each; photo content is verified by file signature). At least one offer and one photo are required (BR-02/BR-03). Validation returns all field errors together so the form can keep entered data (FR-08/FR-09). Card `priceLabel` is `from $X` or `Long stay: ask the owner` (BR-05).

Photos are stored in `UPLOADS_DIR` (`backend/uploads` locally, `/app/uploads` on the `kwetu_uploads` Docker volume).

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
- `src/routes/listings.js`: reference data, browsing, owner CRUD, availability.
- `src/uploads.js`: photo upload validation, storage and cleanup.
- `src/errors.js`, `src/validation.js`: error handling and input validation.
- `migrations/`: versioned SQL migrations.
- `test/`: automated tests.
- `Dockerfile`: backend container image.
- `docker-entrypoint.sh`: runs migrations, then starts the API.