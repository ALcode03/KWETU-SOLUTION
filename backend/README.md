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

## API: messaging (MVP)

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/conversations` | Bearer | Start or reopen the single conversation for `listingId` (201 new, 200 existing); refuses own, taken, archived, unpublished and suspended-owner listings (FR-24/25/30, BR-07/08/09/11/14) |
| `GET` | `/api/conversations` | Bearer | User's inbox with listing summary, last message and `unreadCount` (FR-27) |
| `GET` | `/api/conversations/:id` | Bearer (participant) | Ordered messages with timestamps; marks messages from the other party as read (FR-26/27, NFR-05) |
| `POST` | `/api/conversations/:id/messages` | Bearer (participant) | Send `{ body }`; optional UUID `clientMessageId` makes retries idempotent (FR-26, NFR-09) |

Only the seeker and the listing owner can read or write a conversation; everyone else gets `404`. Messages max 2000 characters. Existing conversations stay readable when a listing is later marked taken or archived. Email notifications (FR-28) and closing conversations (FR-29) are Phase 2.

## API: administration and moderation (MVP)

All endpoints below require an `admin` role (`authenticate` + `requireRole("admin")`); other users get `403`.

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/admin/listings` | All listings, including unpublished/archived and suspended-owner listings, with owner details and photo count (FR-33) |
| `GET` | `/api/admin/listings/:id` | Listing detail, all photos and moderation history (FR-33, BR-13) |
| `GET` | `/api/admin/accounts` | All accounts with roles, status and listing count (FR-33) |
| `GET` | `/api/admin/accounts/:id` | Account detail, their listings and moderation history (FR-33, BR-13) |
| `POST` | `/api/admin/listings/:id/unpublish` | `{ reason }` (5–1000 chars): archives the listing and records the reason + date (FR-34, BR-13) |
| `POST` | `/api/admin/accounts/:id/suspend` | `{ reason }` (5–1000 chars): suspends the account, revokes active sessions and records the reason + date (FR-34, BR-13/14) |

Affected users can read the reason and date via `GET /api/me/moderation-actions`, and listing owners/administrators also see `moderationActions` on `GET /api/listings/:id`. Unpublished listings and suspended-owner listings are hidden from public browsing (BR-14), while existing conversations remain readable (FR-30). Reporting (FR-31/32) and pre-approval (FR-35) are Phase 2.

## Sample apartments (TECH-03 / #12)

`npm run seed` runs the migrations and loads the 7 sample apartments with a separate `neighborhood` field, a property type from the fixed BR-02 list, optional daily price in USD, long-stay flag, availability, and a photo. The source photos live in `backend/seed/photos/` and are copied into `UPLOADS_DIR` under clean `.jpg` names. Re-running the script updates the existing rows instead of creating duplicates; favorites are intentionally not seeded (they belong to each user).

The demo owner account created by the seed is `demo-owner@kwetu.local` (`SEED_OWNER_EMAIL` / `SEED_OWNER_PASSWORD` in `.env`; default password `KwetuSeed123!`). Change or remove this account before any real deployment.

In Docker, run `docker compose exec backend npm run seed`, or start the stack with `RUN_SEED=true docker compose up --build` to seed automatically on startup.

## Scripts
- `npm run dev`: starts the server and restarts it on file changes.
- `npm start`: starts the server once.
- `npm run migrate`: applies pending SQL migrations.
- `npm run seed`: applies migrations and loads/updates the 7 sample apartments (idempotent).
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
- `src/routes/messages.js`: conversations, inbox, ordered messages and read state.
- `src/routes/admin.js`: admin overview, unpublish/suspend actions and recorded reasons.
- `src/uploads.js`: photo upload validation, storage and cleanup.
- `src/errors.js`, `src/validation.js`: error handling and input validation.
- `migrations/`: versioned SQL migrations.
- `scripts/seed.js`: idempotent sample apartment loader.
- `seed/`: sample apartment data and photos.
- `test/`: automated tests.
- `Dockerfile`: backend container image.
- `docker-entrypoint.sh`: runs migrations, then starts the API.