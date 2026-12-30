# Kwetu Solution — Backend

REST API for **Kwetu Solution** (Goma housing & accommodation platform, built to *Project Definition v1.1*).
Handles email/password authentication, server-side sessions, listing publication and moderation, photo uploads, in-app messaging, and administrator tools.

---

## 1. Technology Stack

| Layer | Choice | Notes |
|---|---|---|
| Runtime | **Node.js 22 LTS** (`node:22-alpine` in Docker, `engines.node >= 22`) | Same Node major version as the frontend build |
| HTTP framework | **Express 5** (`express ^5.3.0`) | Modular routers, async error forwarding |
| Database | **PostgreSQL 16** (`pg ^8.23.1`) | Parameterized SQL only; connection pool in `src/db/pool.js` |
| Migrations | `node-pg-migrate ^9.0.1` | Versioned SQL migrations in `migrations/` |
| Auth | Salted `crypto.scrypt` + `jsonwebtoken` (`HS256` pinned) + `user_sessions` table | Revocable server-side sessions, short token payload |
| File uploads | `multer ^2.5.0` (memory storage → magic-byte check → atomic UUID file write) | JPEG / PNG / WebP only, max 5 MB per photo |
| Env loading | `dotenv ^18.0.10` (`quiet: true`) | Never overrides variables already set in the environment |

`npm audit` reports **0 known vulnerabilities** for these dependencies.

---

## 2. Architecture Overview (How a Request Flows)

The backend follows a **layered architecture** with strict separation of concerns. Each layer has one job and only calls the layer directly below it:

```text
Browser / Mobile Client
        │  HTTP/JSON or multipart/form-data
        ▼
Nginx reverse proxy (container `frontend`, port 80 → `backend:5000`)  [or direct :5000 / host dev]
        │
        ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ Express application (src/app.js) — global middleware pipeline                │
│  1. requestContext     → assigns/propagates X-Request-Id for traceable logs    │
│  2. securityHeaders    → CSP, X-Frame-Options, nosniff, Referrer-Policy, ...  │
│  3. corsMiddleware     → strict origin allowlist (never reflects arbitrary)  │
│  4. express.json       → JSON body parser, size-capped (JSON_BODY_LIMIT 256kb)│
│  5. apiRateLimiter     → per-IP fixed-window limit on /api/*                  │
└──────────────────────────────────────────────────────────────────────────────┘
        │
        ▼
src/routes/*.js          THIN routing table ONLY: HTTP method + path + middleware chain
        │                (auth rate limiters, authenticate, requireRole, uploadPhotos)
        ▼
src/middleware/auth.js   authenticate → verifies JWT (HS256/iss/aud/exp) AND re-reads
                         session + user status + roles from PostgreSQL on every call.
                         requireRole('owner') / requireRole('admin') → server-side RBAC.
        │
        ▼
src/controllers/*.js     HTTP adapter: reads validated req params/body/files/user,
                         calls ONE service method, sets status code, returns JSON.
                         No SQL here. No business rules here.
        │
        ▼
src/validation/*.js      Pure input validators (whitelist fields, check types/lengths,
                         return field-level details[] or throw HttpError 400).
                         Called inside services (or controllers) before DB work.
        │
        ▼
src/services/*.js        Business rules & orchestration (BR-xx rules, role/ownership
                         checks, password hashing, session creation, upload magic-byte
                         checks, file cleanup, transaction boundaries via withTransaction).
        │                ├── uses src/utils/* (password, jwt, fileSignature, logger)
        │                └── uses src/repositories/* for persistence
        ▼
src/repositories/*.js    Data access layer. PURE parameterized SQL ($1, $2, ...).
                         Accepts a `db` executor (pool or transaction client).
                         Never touches req/res; never builds SQL from raw user strings
                         (status table names come from a frozen whitelist).
        │
        ▼
PostgreSQL 16            Constraints enforce final integrity (UNIQUE, CHECK, FK,
                         partial unique indexes for one-conversation-per-seeker-listing
                         and idempotent message retries).
```

On **any thrown error**, `asyncHandler` (`src/errors.js`) forwards it to `src/middleware/errorHandler.js`, which:
- Logs a structured, **redacted** error entry with `requestId`.
- Maps known errors (`HttpError`, Multer errors, malformed JSON, PostgreSQL error codes) to safe HTTP status codes and a stable error envelope — **never leaking SQL text, file paths, or stack traces**.

### Trace example: `POST /api/listings` (owner publishes a place with photos)

1. `src/app.js` — request gets `X-Request-Id`, security headers, CORS check, body-size caps, global `/api` rate limiter.
2. `src/routes/listings.js` — matches `POST /listings` and runs:
   `authenticate` → `requireRole("owner")` → `uploadPhotos` → `listingController.createListing`.
3. `src/middleware/auth.js` — verifies `Authorization: Bearer <jwt>` with pinned `HS256`, `issuer: "kwetu-api"`, `audience: "kwetu-client"`; loads the session from `user_sessions` by `sid` claim, rejects expired/revoked sessions, loads the user and their current roles and account status from the database (suspension takes effect immediately, not at token expiry).
4. `src/services/uploadService.js` (`uploadPhotos`) — Multer accepts up to `MAX_PHOTOS_PER_LISTING` (default 6) files on field `photos`, each capped at `MAX_PHOTO_BYTES` (default 5 MB). Oversize or unexpected-field errors become clean 413/400 `upload_error` responses.
5. `src/controllers/listingController.js` — passes `req.body`, `req.files`, and `req.user` to `listingService.createListing(...)` and responds `201` with `{ listing }`.
6. `src/services/listingService.js` —
   - validates fields via `src/validation/listing.js` (all field errors collected together per BR-02/BR-03/FR-08);
   - checks every uploaded file's **magic bytes** with `src/utils/fileSignature.js` (rejecting renamed `.exe`/`.html`/scripts with 400 `upload_error` and deleting any partially written files);
   - opens a DB transaction with `withTransaction(...)` from `src/db/pool.js`;
   - resolves/creates the neighborhood row and looks up fixed property type + status IDs via `referenceRepository` (whitelisted table names);
   - writes photos to disk with random UUID filenames (`open` flag `wx` — never overwrites an existing file);
   - inserts `listings` and `listing_photos` rows via `listingRepository` (all SQL uses `$1, $2, ...` placeholders);
   - commits atomically (rolls back DB rows and unlinks written files if anything fails).
7. `src/services/formatters.js` — shapes the API response DTO (`id`, `neighborhood`, `propertyType`, `priceLabel`, `photos[].url`, etc.) so DB column names never leak directly.

### Trace example: `POST /api/conversations/:id/messages` (reliable send)

`routes/messages.js` → `authenticate` → `messageController.sendMessage` → `conversationService.sendMessage` (validates text length, verifies `req.user` is seeker or owner of that conversation — non-participants get **404**, never 403 enumeration) → `conversationRepository` inside `withTransaction` inserts message + updates `last_read` state, using `client_message_id` + partial unique index so a client retry after a network timeout **replays safely** (`replayed: true`, HTTP 200) instead of duplicating the message (NFR-09).

---

## 3. Directory Structure (and Why Each Piece Exists)

```text
backend/
├── Dockerfile                    # node:22-alpine, su-exec, npm ci --omit=dev, unprivileged runtime
├── docker-entrypoint.sh          # chowns uploads volume, runs migrations (+optional seed) as node,
│                                 # then execs server as node (uid 1000) — never leaves HTTP on root
├── package.json                  # type: module (ES modules), scripts, pinned dependencies, engines >=22
├── migrations/                   # SQL migrations run by node-pg-migrate (in order, transactional)
│   ├── 1797811200000_initial-schema.sql       # users, roles, user_roles, account_statuses,
│   │                                         # neighborhoods, property_types, listings, photos, statuses
│   ├── 1797811200001_add-user-sessions.sql    # revocable server-side sessions (sid in JWT)
│   ├── 1797811200002_listing-support.sql      # listing/photo constraints, availability indexes
│   └── 1797811200003_message-resend.sql       # conversations, messages, client_message_id idempotency
├── scripts/
│   ├── migrate.js                # OS-agnostic wrapper: loads backend/.env + root .env, resolves config.databaseUrl,
│   │                             # exports DATABASE_URL, then invokes node-pg-migrate (default: up; args forwarded)
│   └── seed.js                   # Idempotent loader for 7 sample Goma apartments + demo owner (runs migrations first)
├── seed/
│   ├── sample-apartments.json    # Seed listing data (references fixed property types, neighborhoods)
│   └── photos/                   # Local user-provided sample photos (no external URLs, no placeholders)
├── test/                         # Integration & security tests (node:test, real PostgreSQL test DB)
│   ├── auth.test.js              # FR-01/02/03/06, capital rule, legacy login, headers, CORS, invalid JSON
│   ├── listings.test.js          # FR-07..11/13/14/15/18/19, ownership, photo upload magic bytes, limits
│   ├── messages.test.js          # FR-24..27/30, BR-07/08/09/11, NFR-05 privacy, NFR-09 retry idempotency
│   ├── admin.test.js             # FR-33/34, BR-13/14, session revocation, moderation reasons
│   ├── seed.test.js              # Seed creates 7 apartments then updates idempotently (0 duplicates)
│   ├── password.test.js          # Unit tests: scrypt, legacy hash verify, JWT pinning, magic bytes, log redaction
│   └── security.test.js          # Rate-limit 429 + Retry-After, login credential-stuffing lockout, SQLi probes
├── test-utils/
│   └── helpers.js                # Test server bootstrap, DATABASE_URL forcing to test DB, cleanup helpers
└── src/
    ├── server.js                 # Process entrypoint: verifies DB connectivity, listens on 0.0.0.0:PORT,
    │                             # graceful SIGTERM/SIGINT shutdown (drains HTTP + closes pg pool)
    ├── app.js                    # Express app factory (createApp): global middleware + route mounting
    │                             # + /uploads static serving with hardened headers + 404 + errorHandler
    ├── errors.js                 # HttpError(status, code, message, details) + asyncHandler wrapper
    │
    ├── config/
    │   └── env.js                # Single source of truth for configuration: parses/validates env vars,
    │                             # enforces strong JWT secret & DATABASE_URL in production, test DB guard
    │
    ├── db/
    │   └── pool.js               # pg Pool singleton, query(), getClient(), withTransaction(fn),
    │                             # checkDatabaseConnection(), closePool()
    │
    ├── middleware/               # Cross-cutting HTTP concerns (no business logic)
    │   ├── auth.js               # authenticate, optionalAuthenticate, requireRole(...roles)
    │   ├── cors.js               # Origin allowlist + preflight handling (CORS_ORIGIN env list)
    │   ├── errorHandler.js       # Central error mapping + notFoundHandler + Multer/PG code translation
    │   ├── rateLimit.js          # Fixed-window in-memory limiter factory + api/register/login limiters
    │   ├── requestContext.js     # Generates X-Request-Id per request for log correlation
    │   └── securityHeaders.js    # CSP, nosniff, frame denial, Permissions-Policy, HSTS (HTTPS prod only)
    │
    ├── routes/                   # Thin URL → middleware → controller wiring (no logic)
    │   ├── auth.js
    │   ├── listings.js
    │   ├── messages.js
    │   └── admin.js
    │
    ├── controllers/              # HTTP request/response translation only
    │   ├── authController.js
    │   ├── listingController.js
    │   ├── messageController.js
    │   └── adminController.js
    │
    ├── services/                 # Business logic, transactions, file handling, orchestration
    │   ├── authService.js         # register, login (timing-safe), logout, session issuance/revocation
    │   ├── listingService.js      # CRUD, availability, filters, ownership rules, publish/archive rules
    │   ├── conversationService.js # start/list/get/send, participant checks, idempotent resend
    │   ├── adminService.js        # unpublish, suspend (+revoke sessions), moderation history, self-guards
    │   ├── uploadService.js       # Multer config, magic-byte validation, UUID disk writes, safe deletion
    │   └── formatters.js          # DB row → public JSON shape (hides internal columns/password hashes)
    │
    ├── repositories/             # Parameterized SQL queries ONLY (one file per aggregate/table group)
    │   ├── userRepository.js     # users + user_roles queries
    │   ├── sessionRepository.js  # user_sessions create/find/revoke/touch
    │   ├── listingRepository.js  # listings, photos, neighborhoods, public/owner/admin queries
    │   ├── conversationRepository.js # conversations, messages, unread counts, idempotency lookups
    │   ├── moderationRepository.js   # moderation_actions history queries
    │   └── referenceRepository.js    # property types, neighborhoods, getStatusId (frozen table whitelist)
    │
    ├── validation/               # Input validation schemas/functions (pure, no DB or HTTP dependencies)
    │   ├── common.js             # fieldError helper, positive integer ID parsing
    │   ├── auth.js               # displayName, email, password presence on login
    │   ├── listing.js            # BR-02/BR-03 field rules + filter rules
    │   ├── message.js            # non-empty text limits, clientMessageId validation
    │   ├── moderation.js         # reason length (5–1000 chars)
    │   └── index.js              # barrel re-export of validators
    │
    ├── utils/                    # Stateless helpers with zero domain knowledge
    │   ├── password.js           # scrypt hash/verify (constant-time), dummy-hash verify, policy checks
    │   ├── jwt.js                # signSessionToken / verifySessionToken (HS256, iss, aud pinned)
    │   ├── fileSignature.js      # Magic-byte detector for JPEG, PNG, WebP (ignores client MIME claim)
    │   └── logger.js             # JSON structured logger (info/warn/error) with secret redaction
    │
    └── [Backward-compatibility shims at src root]
        ├── config.js             # re-exports config from ./config/env.js
        ├── db.js                 # re-exports pool/query/withTransaction from ./db/pool.js
        ├── auth.js               # re-exports hashPassword/verifyPassword + auth middleware helpers
        ├── uploads.js            # re-exports from ./services/uploadService.js
        └── validation.js         # re-exports from ./validation/index.js
```

> **Why keep the small `src/*.js` root shim files?** Earlier project scripts and external imports referenced `src/db.js`, `src/auth.js`, `src/uploads.js`, `src/config.js`, and `src/validation.js`. Keeping 3-line re-export shims means existing tooling does not break, while all real code lives in the clean layered folders above. New code should import directly from the subfolders.

---

## 4. Environment Variables

**Template file:** copy **[`backend/.env.example`](.env.example)** to `backend/.env` when running the backend directly on your machine (`npm run dev`, `npm start`, `npm run migrate`, `npm run seed`, `npm test`). Every variable below is listed and commented in that file.

`src/config/env.js` loads `backend/.env` (if present), then root `.env` — **without overwriting variables already set by the shell, Docker Compose, or Render**. **Never commit a real `.env` file** (`.gitignore` ignores `.env` everywhere and explicitly un-ignores only `.env.example` templates).

### Core & Database

| Variable | Default (dev) | Production requirement | Purpose |
|---|---|---|---|
| `NODE_ENV` | `development` | `production` (or `test` for tests) | Toggles strict fail-fast guards (DB URL, JWT secret, CORS, seed password, DB password) |
| `PORT` | `5000` | Set by platform (`PORT` injected by Render; Compose pins `5000`) | HTTP listen port **inside the container/process** (host port mapping is configured in Compose via `BACKEND_PORT`) |
| `DATABASE_URL` | built from `DEV_DB_*` on `127.0.0.1` | **Required in production** (no localhost fallback; `change_me...` passwords rejected). In Compose override the container URL with `DOCKER_DATABASE_URL` in root `.env`. | `postgresql://user:pass@host:5432/dbname` (on Render paste the **Internal Database URL**) |
| `DOCKER_DATABASE_URL` | unset (Compose derives `postgresql://DEV_DB_USER:DEV_DB_PASSWORD@kwetu-solution-db-dev:5432/DEV_DB_NAME`) | Set when `NODE_ENV=production` in Compose | Optional explicit container `DATABASE_URL` used **only** by `docker-compose.yml` (not read by `env.js` on host) |
| `DATABASE_SSL` | `false` | `false` for Render Internal DB URL / local Docker; `true` (or `no-verify`) for Render External URL | `false` = no TLS; `true`/`no-verify` = TLS without CA pinning (`rejectUnauthorized: false`); `require`/`verify` = TLS with CA verification (`rejectUnauthorized: true`). If unset, `sslmode=require`/`verify-*` in `DATABASE_URL` also enables TLS. |
| `DEV_DB_USER` / `DEV_DB_PASSWORD` / `DEV_DB_NAME` | `developer` / `change_me_dev_password` / `kwetu_solution_db_dev` | Strong password (never `change_me...` in prod) | Used to build local dev `DATABASE_URL` and by Compose |
| `DEV_DB_HOST` / `DEV_DB_PORT` | `127.0.0.1` / `5533` | n/a | Host-run dev connection host/port (`DEV_DB_PORT` is also Compose's published host port) |
| `TEST_DATABASE_URL` | derived from `TEST_DB_*` | n/a | Explicit test DB URL (overrides `TEST_DB_*` for tests) |
| `TEST_DB_USER` / `TEST_DB_PASSWORD` / `TEST_DB_NAME` / `TEST_DB_PORT` | `tester` / `change_me_test_password` / `kwetu_solution_db_test` / `5511` | n/a | Dedicated test DB settings |
| `DB_POOL_MAX` | `10` | tune for load | Maximum `pg` connections per Node process |
| `DB_IDLE_TIMEOUT_MS` | `30000` | — | Idle client eviction timeout |
| `DB_CONNECTION_TIMEOUT_MS` | `5000` | — | Fail fast if DB is unreachable |

**Test safety guard:** when `NODE_ENV=test`, `env.js` refuses to start if the target database name does not contain `"test"` — tests can never wipe or mutate a dev/prod database.

### Security, Sessions, CORS, Rate Limiting

| Variable | Default | Description |
|---|---|---|
| `AUTH_API_JWT_SECRET_KEY` | Built-in dev-only secret outside production (warns if weak) | **Required in production.** Must be ≥32 random chars and not a known dev/placeholder secret (`change_me`, `replace_with`, `kwetu-local-dev-only`, `not-for-production`, repeated characters — `isWeakSecret`). Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `AUTH_SESSION_TTL_SECONDS` | `604800` (7 days, max 30 days) | Lifetime of JWT **and** server-side session row |
| `CORS_ORIGIN` | `http://localhost:6080,http://127.0.0.1:6080` **only outside production** | Comma-separated allowed browser origins. **In production `CORS_ORIGIN` is REQUIRED and the backend refuses to start if it is blank, or contains `*`.** Outside production, localhost/LAN origins (for phone testing on Wi-Fi) are also permitted; in production ONLY the exact listed origins are allowed (must be `https://` in production per `cors.js` / checklist). |
| `TRUST_PROXY_HOPS` | `0` locally, `1` in Compose | Number of trusted reverse-proxy hops for Express `trust proxy`, so rate limiting and HSTS use the real client IP from `X-Forwarded-For` (set by our Nginx). |
| `RATE_LIMIT_ENABLED` | `true` (`false` when `NODE_ENV=test` unless forced) | Master switch for in-memory rate limiters |
| `API_RATE_LIMIT_WINDOW_MS` / `API_RATE_LIMIT_MAX` | `60000` / `600` | General `/api/*` limit per IP |
| `AUTH_RATE_LIMIT_WINDOW_MS` | `900000` (15 min) | Auth limiter window |
| `AUTH_REGISTER_RATE_LIMIT_MAX` | `30` | Registrations per 15 min per IP |
| `AUTH_LOGIN_RATE_LIMIT_MAX` | `10` | Login attempts per 15 min per **IP + email** pair (stops credential stuffing without letting an attacker lock out a victim from other networks) |

### Uploads & Seed

| Variable | Default | Description |
|---|---|---|
| `UPLOADS_DIR` | `backend/uploads` locally, `/app/uploads` in Docker | Where photos are stored (named volume `kwetu_uploads` in Compose) |
| `MAX_PHOTO_BYTES` | `5242880` (5 MB) | Hard server-side per-photo limit (client compresses before upload too) |
| `MAX_PHOTOS_PER_LISTING` | `6` | Max photos per listing |
| `JSON_BODY_LIMIT` | `256kb` | Max JSON request body size (protects against oversized-body DoS) |
| `RUN_SEED` | `false` | Set `true` in environment to run `scripts/seed.js` on container startup (idempotent) |
| `SEED_OWNER_EMAIL` | `demo-owner@kwetu.local` | Demo owner account email used by seed |
| `SEED_OWNER_PASSWORD` | `KwetuSeed123!` (local demo only) | **Production guard:** if `NODE_ENV=production` and `RUN_SEED=true`, seed **refuses to run** with the default password — you must provide a strong `SEED_OWNER_PASSWORD` (≥8 chars, capital letter). |

---

## 5. Running the Backend

### Option A — Recommended: everything in Docker (from repository root)

Prerequisite: Docker Desktop / Docker Engine with **Docker Compose v2+**. No `.env` is required for a local run.

```bash
# From the repository root:
docker compose up --build
```

This starts PostgreSQL (`kwetu-solution-db-dev`), runs migrations automatically in `docker-entrypoint.sh`, starts the API as the unprivileged `node` user, and starts the React + Nginx frontend:

- Web app: `http://localhost:6080` (all `/api` calls go through Nginx to `http://backend:5000`)
- Direct API (optional, published on host port `BACKEND_PORT`/`PORT`, default `5000`): `http://localhost:5000/api/health`

Optional seed on startup (first run only is enough — script is idempotent):

```bash
RUN_SEED=true docker compose up -d
# Or run it once inside the running container without changing env:
docker compose exec backend node scripts/seed.js
```

Useful operational commands:

```bash
docker compose ps                                  # service health + published ports
docker compose logs -f backend                     # structured JSON logs
docker compose exec backend id                     # check exec user (server process runs as node, uid 1000)
docker compose exec -u node backend node scripts/seed.js
```

### Option B — Run directly on your host machine (development)

Prerequisites: **Node.js ≥ 22** (`node -v`), npm, and a reachable PostgreSQL 16.

```bash
cd backend
npm ci

# Start only the database containers if you want Docker Postgres without the app:
# (from repo root)
# docker compose up -d kwetu-solution-db-dev

export DATABASE_URL="postgresql://developer:change_me_dev_password@127.0.0.1:5533/kwetu_solution_db_dev"   # Windows PowerShell: $env:DATABASE_URL="..."
npm run migrate          # run node-pg-migrate up
npm run seed             # optional: load 7 sample apartments (idempotent)
npm run dev              # node --watch src/server.js (auto-restart on file changes)
```

`npm start` runs `node src/server.js` without watch mode.

### npm scripts

| Script | Command | Description |
|---|---|---|
| `npm start` | `node src/server.js` | Start production server (no watch) |
| `npm run dev` | `node --watch src/server.js` | Start local dev server with auto-reload |
| `npm test` | `node --test --test-concurrency=1` | Run all 45 tests sequentially against the test DB |
| `npm run migrate` | `node scripts/migrate.js` | Apply pending SQL migrations against `config.databaseUrl` (`backend/.env` → root `.env` → `DEV_DB_*` defaults), forwarded to `node-pg-migrate`. Works on Windows PowerShell without manual `export`. Extra args forwarded (e.g. `npm run migrate -- up --dry-run`). |
| `npm run seed` | `node scripts/seed.js` | Migrate (using resolved `config.databaseUrl`) then upsert the 7 sample apartments idempotently |

---

## 6. API Reference

Base path: **`/api`**. All responses are JSON. Protected routes require `Authorization: Bearer <token>`.

### Authentication

| Method | Path | Access | Body / Notes | Success |
|---|---|---|---|---|
| `POST` | `/api/auth/register` | Public (30 / 15 min per IP) | `{ displayName, email, password }` — password must be 8–128 chars with ≥1 capital `A–Z`. Assigns `seeker` and `owner` roles (A-04). Returns `token` and `user`. | `201` |
| `POST` | `/api/auth/login` | Public (10 / 15 min per IP+email) | `{ email, password }` — presence checked only (legacy lowercase passwords of existing accounts still work). Generic error on wrong email or password. | `200` |
| `POST` | `/api/auth/logout` | Logged in | Revokes current session row in `user_sessions` | `204` |
| `GET` | `/api/auth/me` | Logged in | Returns current `user` (fresh roles & account status from DB) | `200` |

### Reference & Listings

| Method | Path | Access | Notes | Success |
|---|---|---|---|---|
| `GET` | `/api/neighborhoods` | Public | Neighborhoods present in DB | `200` |
| `GET` | `/api/property-types` | Public | Fixed list: Studio, One Room Apartment, Two Bedroom Apartment, Family House | `200` |
| `GET` | `/api/listings` | Public | Filters (combine freely): `neighborhood`, `propertyType`, `availability` (`available`/`taken`), `offer` (`daily`/`long_stay`). Shows `published` listings of active owners (BR-06). | `200` |
| `GET` | `/api/listings/:id` | Public (+optional auth) | Full listing details + photos + owner display name. Non-published listings return 404 to non-owners/admins. | `200` |
| `GET` | `/api/owner/listings` | `owner` | Caller's own listings with publication status, availability, unread message count (FR-13). | `200` |
| `POST` | `/api/listings` | `owner` | `multipart/form-data`: `neighborhood`, `propertyType` (or `propertyTypeId`), `dailyPriceUsd` and/or `acceptsLongStay`, `description`, `photos` (1–6 files). Publishes immediately (D-03). | `201` |
| `PUT` | `/api/listings/:id` | `owner` (own listing) or `admin` | `multipart/form-data` update; optional `removePhotoIds` (JSON array string). Keeps existing conversations intact. | `200` |
| `PATCH` | `/api/listings/:id/availability` | `owner` (own listing) or `admin` | `{ availability: "available" \| "taken" }` (FR-11) | `200` |
| `DELETE` | `/api/listings/:id` | `owner` (own listing) or `admin` | Archives listing (`publicationStatus: "archived"`) instead of destroying message history. | `200` |

Photo URLs are returned as `/uploads/<uuid>.<ext>` and served by Express (`/uploads/*`) with `Content-Type` from extension, `X-Content-Type-Options: nosniff`, restrictive sandbox CSP, and `Cross-Origin-Resource-Policy`.

### Messaging

| Method | Path | Access | Body / Notes | Success |
|---|---|---|---|---|
| `POST` | `/api/conversations` | Logged in (seeker) | `{ listingId, body? , message? }` — starts or returns existing conversation for this seeker+listing (BR-08). Blocked with 409 `conversation_not_allowed` on own listing (BR-09) or taken/unpublished/suspended-owner listings (BR-07). | `201` (new) or `200` (existing) |
| `GET` | `/api/conversations` | Logged in | Inbox: caller's conversations (as seeker or owner) with listing summary, counterpart, last message, unread count, `unreadConversationCount` (FR-27). | `200` |
| `GET` | `/api/conversations/:id` | Participant only | Conversation metadata + ordered messages; marks caller's read cursor so unread indicator clears. Non-participants receive **404** (NFR-05). | `200` |
| `POST` | `/api/conversations/:id/messages` | Participant only | `{ body, clientMessageId }` — participant check; resending with same `clientMessageId` returns existing message (`replayed: true`, HTTP 200); conflicting reuse returns 409 (NFR-09). | `201` / `200` |

### Moderation & Administration

| Method | Path | Access | Body / Notes | Success |
|---|---|---|---|---|
| `GET` | `/api/me/moderation-actions` | Logged in | Actions affecting **your** account or listings, with admin reason and date (FR-34 owner-reads-reason flow) | `200` |
| `GET` | `/api/admin/listings` | `admin` | All listings regardless of publication/availability status, including suspended owners' listings (FR-33) | `200` |
| `GET` | `/api/admin/listings/:id` | `admin` | Any listing by ID | `200` |
| `POST` | `/api/admin/listings/:id/unpublish` | `admin` | `{ reason }` (5–1000 chars) — sets listing to `archived`, hides from public, records moderation action (BR-13) | `200` |
| `GET` | `/api/admin/accounts` | `admin` | All accounts with roles and account status | `200` |
| `GET` | `/api/admin/accounts/:id` | `admin` | Single account detail | `200` |
| `POST` | `/api/admin/accounts/:id/suspend` | `admin` | `{ reason }` — suspends account, **revokes all active sessions**, hides its listings (BR-14). Cannot suspend yourself (403). | `200` |

No public endpoint can create an `admin` account — promote a trusted user directly in the database (`INSERT INTO user_roles ... WHERE role = 'admin'`) or seed tooling only.

### Response & Error Envelope

Success responses return resource objects directly (e.g. `{ user, token }`, `{ listing }`, `{ listings: [...] }`).

Error responses always use a consistent shape (never stack traces or raw SQL errors):

```json
{
  "error": {
    "code": "validation_error",
    "message": "Invalid listing details.",
    "details": [
      { "field": "offer", "message": "Provide a daily price, offer long stay, or both." }
    ]
  }
}
```

| Status | `error.code` examples | Meaning |
|---|---|---|
| `400` | `validation_error`, `invalid_json` | Input failed validation; `details` lists every invalid field so the UI can keep form values (FR-08) |
| `401` | `unauthorized` | Missing/expired/revoked session, or wrong login credentials (same message for unknown email vs wrong password) |
| `403` | `forbidden` | Authenticated but role/status not allowed (e.g. suspended user login, self-suspension, non-admin on `/api/admin/*`) |
| `404` | `not_found` | Resource not found — or conversation/resource hidden from you (anti-enumeration, NFR-05) |
| `409` | `email_in_use` (or conflict code), `conversation_not_allowed`, duplicate retry conflict | State conflict (duplicate email registration FR-03, BR-07/BR-08 rules, idempotency key conflict, DB `23505`/`23503`) |
| `413` | `upload_error` | Uploaded file exceeds `MAX_PHOTO_BYTES` (Multer `LIMIT_FILE_SIZE`) |
| `429` | `rate_limited` | Rate limit exceeded; includes `Retry-After` and `RateLimit-*` headers |
| `500` | `internal_error` | Unexpected server error (logged internally with `requestId`; generic message returned) |
| `503` | `database_unavailable` | Database connection lost/unreachable (transient infra failure) |

---

## 7. Security Design (Vulnerability Audit & Controls)

The backend was hardened and restructured against common web application vulnerabilities (OWASP Top 10):

| Threat | Mitigation implemented (and where) |
|---|---|
| **SQL injection** | **4 independent layers (full audit evidence in [§7.1](#71-sql-injection-audit-evidence) below):** (1) zero JS template interpolation in any repository SQL (`grep -rn '\${' src/repositories/` → 0 matches); dynamic status-table and status-column choices select complete pre-written SQL strings from frozen maps. (2) 100% `pg` positional parameters (`$1, $2, ...`) using PostgreSQL's extended query protocol (Parse/Bind). (3) Runtime query guard (`src/db/queryGuard.js`) wrapped around every pool and transaction `query()` in `src/db/pool.js` (blocks stacked `;` statements, placeholder/param arity mismatches, NUL bytes, config-object bypasses, and non-scalar object params). (4) Strict input validation/length caps/enum whitelists + `isSafeIdString` numeric range checks. Verified live against PostgreSQL in `test/sql-safety.test.js` and `test/security.test.js`. |
| **Weak password storage / rainbow tables** | `src/utils/password.js` uses `crypto.scrypt` with random 16-byte per-user salt, parameters `N=32768, r=8, p=1` (`maxmem` 128 MB), stored self-describing as `scrypt$32768$8$1$<salt>$<hex>`. Verification uses `crypto.timingSafeEqual` and always runs against a dummy hash when an email is unknown (constant-time user-enumeration defense). Legacy 3-part hashes from earlier builds still verify so existing users are not locked out. |
| **Brute force / credential stuffing / user enumeration** | Login returns the **same generic 401 message** whether the email exists or password is wrong (US02). Login limiter: 10 attempts per 15 min per IP+email; register limiter: 30 per 15 min per IP; global API limiter: 600/min per IP — all return `429` with `Retry-After`. `TRUST_PROXY_HOPS` configured so attackers cannot spoof `X-Forwarded-For` to bypass IP limits. |
| **Session hijacking / non-revocable JWTs** | JWTs are signed with `HS256` algorithm pinned (`algorithms: ["HS256"]`, rejecting `alg: none` and RS256 confusion), plus fixed `issuer`, `audience`, and `exp` (`src/utils/jwt.js`). Every JWT carries `sid` bound to a `user_sessions` DB row: logout, suspension, or account revocation **invalidates the token immediately** (tested in `admin.test.js` and `auth.test.js`). Roles and account status are read fresh from the DB on every request, never trusted solely from token claims. |
| **Weak JWT secrets in production** | `config/env.js` `isWeakSecret()` rejects missing, <32-char, or placeholder secrets (`change_me...`, `replace_with...`, repeated characters) when `NODE_ENV=production` and refuses to boot. |
| **Broken access control / IDOR** | All authorization is enforced on the **server** (NFR-05): `authenticate` + `requireRole(...)` middleware on routes; ownership checks in services (`listing.owner_id === req.user.id` for owner edits; admin-only overrides explicit); non-participants get `404` on conversations so IDs cannot be probed. Non-admin tokens are rejected on `/api/admin/*` even if forged with `alg:none` (tested). |
| **Malicious file upload / webshell upload / path traversal** | 1) Size cap in Multer (`LIMIT_FILE_SIZE` → 413 before buffer is processed). 2) File count cap (6) and field-name whitelist (`photos` only — other file fields rejected cleanly). 3) **Magic-byte inspection** of the first bytes (`fileSignature.js`) — file extensions and client `Content-Type` headers are never trusted; disguised executables/scripts/HTML are rejected with 400 and any temporary writes unlinked. 4) Stored filenames are cryptographically random **UUIDs** with extension derived **only from verified magic bytes** (`.jpg`, `.png`, `.webp`), opened with exclusive-create flag `wx` to prevent overwrite/symlink attacks. 5) Deletion only removes files matching strict UUID patterns owned by that listing — seed photos (`seed-*.jpg`) or foreign files are never deleted by cleanup. 6) Seed script validates `path.basename(photo) === photo` and `/^seed-[a-z0-9-]+\.jpg$/` to block path traversal. 7) `/uploads` served with `Content-Disposition`/CSP `sandbox` + `default-src 'none'`, `nosniff`, `Cross-Origin-Resource-Policy: same-site`. |
| **Cross-site scripting (XSS)** | Pure JSON API (no HTML templating). React escapes text by default (no `dangerouslySetInnerHTML`). Strict Content-Security-Policy headers on API and static responses. Uploads served with `nosniff` and sandbox CSP so even a hypothetical polyglot file cannot execute scripts in origin. |
| **CSRF** | Authentication uses `Authorization: Bearer` header stored by the SPA — **not ambient cookies** — so cross-site form POSTs cannot ride on browser credentials. CORS sets `credentials: false` (no `Access-Control-Allow-Credentials`). |
| **CORS abuse (reflected origins)** | `src/middleware/cors.js` compares `Origin` against an explicit allowlist (`CORS_ORIGIN` comma-list + local dev origins only when not production). Disallowed origins receive **no** `Access-Control-Allow-Origin` header (never `*`, never echoing arbitrary origins). |
| **Clickjacking, MIME sniffing, protocol downgrade** | `securityHeaders.js` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and strict CSP. `Strict-Transport-Security` is added only when `isProduction && req.secure` (safe behind TLS-terminating proxy with `TRUST_PROXY_HOPS=1`). `x-powered-by` disabled in Express and `server_tokens off` in Nginx. |
| **Denial of service (body/upload abuse)** | `express.json({ limit: "256kb" })`, Multer file size/count limits, strict rate limits on CPU-heavy scrypt password endpoints (register/login), connection and idle timeouts on the DB pool, clean graceful shutdown (`server.closeAllConnections()` + `closePool()`). |
| **Mass assignment / parameter tampering** | Validators read only explicit whitelisted fields (`displayName`, `email`, `password`, listing fields, etc.) — `req.body` is never spread into `INSERT`/`UPDATE` statements. `role` supplied by a client on registration is ignored (server always assigns `seeker` + `owner`). |
| **Sensitive data exposure (logs, errors, API responses)** | `formatters.js` never serializes `password_hash` or internal session data. `logger.js` redacts credentials embedded in PostgreSQL URLs (`postgresql://user:***@host`) and JWT-shaped strings. `errorHandler.js` converts database errors (`23505`/`23503` → 409, `23502`/`23514`/`22P02` → 400, connectivity codes → 503) without exposing constraint SQL or stack traces; unexpected 500s are logged server-side only. Every log entry and response shares `X-Request-Id`. |
| **Secret sprawl inside containers** | `docker-compose.yml` does **not** use `env_file` to dump `.env` into containers — it passes an explicit allowlist of variables to `backend`. The backend container never receives `PGADMIN_PASSWORD`, `PROD_DB_PASSWORD`, or other unrelated credentials. `.env` is gitignored. |
| **Container privilege escalation / persistence** | `backend/Dockerfile` + `docker-entrypoint.sh`: root is used **only** at startup to `chown` `/app/uploads` (fixing legacy root-owned volumes), then migrations and the HTTP server run as **`node` (uid 1000)** via `su-exec`. Compromise of the Node process cannot write application code under `/app/src` (owned by root/read-only to `node`) or bind privileged ports. All database ports published to the host are bound to **`127.0.0.1`** (not exposed to LAN/Wi-Fi). |
| **HTTPS (NFR-04)** | HTTPS termination belongs at the production reverse proxy / load balancer (Let's Encrypt or platform TLS). App already supports `req.secure` via `trust proxy` and emits HSTS only on secure production requests. **Do not expose plain HTTP to the public internet in production.** |

### 7.1 SQL Injection Audit Evidence

Following teacher feedback, we audited **every SQL statement** in the codebase (`src/repositories/*.js`, `src/db/`, `migrations/`, `scripts/migrate.js`, `scripts/seed.js`). Per the teacher's explicit guidance (*"I am not asking you to completely refactor your backend architecture right now"*), we **did not** do a risky last-minute ORM rewrite to Sequelize/Prisma. Instead we made raw `pg` usage provably safe and added a runtime enforcement layer plus live injection tests:

| File audited | How SQL is constructed | Dynamic identifiers? | Parameters |
|---|---|---|---|
| `src/repositories/referenceRepository.js` | Fixed SQL string literals only; `getStatusId` selects a complete SQL string from frozen `STATUS_QUERIES` map keyed by the 4 known status tables | **None interpolated** — unknown table keys rejected before querying | `$1` (`statusCode`) |
| `src/repositories/listingRepository.js` | Fixed `SQL_*` string literals; optional filters use typed `NULL` parameter predicates (`($1::text IS NULL OR ...)`); `updateListingStatusColumn` selects complete pre-written SQL from frozen `STATUS_UPDATE_QUERIES` map | **None interpolated** — unknown column keys throw `Unsupported listing status column` | `$1, $2, ...` with explicit casts (`$n::int`, `$n::text`, etc.); IDs validated by `isSafeIdString` (`^\d{1,15}$`, ≤ 2147483647) so huge numbers never cause bigint-cast 500s |
| `src/repositories/conversationRepository.js` | Fixed SQL string literals, including a separate literal `FOR UPDATE OF c` row-lock query (no string concatenation of `FOR UPDATE` clauses) | **None interpolated** | `$1, $2, ...` |
| `src/repositories/moderationRepository.js` | Fixed SQL string literals; filter fields whitelisted via `ALLOWED_MODERATION_FILTERS` (`listingId`, `targetUserId`, `actionId`) mapped to static SQL clauses with typed `NULL` params | **None interpolated** — unknown filter keys rejected | `$1, $2, ...` |
| `migrations/*.sql`, `scripts/migrate.js`, `scripts/seed.js` | Static `.sql` migration files; seed uses fixed SQL strings with `$1, $2, ...` inside `withTransaction` and `execFileSync` **without** `shell: true` | None from user input | `$1, $2, ...` |
| `src/auth.js` / `src/db.js` | No SQL strings (re-export / token helpers only) | n/a | n/a |

**How to verify this yourself (classroom demo commands, from repo root):**

```bash
# 1. Zero JavaScript template interpolation anywhere in repositories (prints nothing):
grep -rn '\${' backend/src/repositories/

# 2. Runtime guard + static source audit + live PostgreSQL SQLi attacks + prod env fail-fast tests:
cd backend
npm test
```

**What the runtime query guard (`src/db/queryGuard.js`) blocks even if a future developer writes a bad query:**
- Non-string or `{ text, values }` config-object queries (forces explicit `pool.query(staticSql, paramsArray)`).
- Stacked statements (`SELECT 1; DROP TABLE users` — semicolons outside quoted strings / dollar-quoted bodies / comments throw `SQL safety guard`).
- Placeholder/parameter count mismatch (`max($n) !== params.length`, e.g. `SELECT $2` with 1 parameter).
- NUL bytes (`\0`) and non-scalar object parameters (plain objects with custom `toString` coercion cannot smuggle SQL).

---

## 8. Database Schema Summary

Migrations live in `migrations/` and are applied automatically by the Docker entrypoint or `npm run migrate`.

| Table | Purpose / key integrity rules |
|---|---|
| `users` | `id`, `display_name`, `email` (unique case-insensitively / normalized lowercase), `password_hash`, `account_status_id` FK |
| `account_statuses` | Reference table: `active`, `suspended` (whitelist-only lookups) |
| `roles` / `user_roles` | Roles `seeker`, `owner`, `admin`; many-to-many join with `PRIMARY KEY (user_id, role_id)`. Self-registered users get `seeker` + `owner` (A-04). |
| `user_sessions` | Server-side session records (`id` = `sid` UUID, `user_id`, `expires_at`, `revoked_at` / session state) — enables real logout and instant suspension |
| `property_types` | Fixed reference list of 4 property types |
| `neighborhoods` | Neighborhood names (unique normalized name) |
| `listings` | `owner_id` FK, `neighborhood_id` FK, `property_type_id` FK, single `publication_status_id` FK and single `availability_status_id` FK (NFR-08: a listing cannot hold two availability statuses), `daily_price_usd` (nullable), `accepts_long_stay` boolean, `description`, timestamps. CHECK constraint enforces BR-03 (daily price or long stay required). |
| `publication_statuses` | `published`, `archived` (plus reference states) — listings publish immediately per D-03; unpublish maps to `archived`. |
| `availability_statuses` | `available`, `taken` |
| `listing_photos` | `listing_id` FK (ON DELETE CASCADE), `image_url`, `position` |
| `conversations` | `listing_id` FK, `seeker_id` FK, owner resolved via listing, timestamps, read markers — uniqueness of one conversation per `(seeker_id, listing_id)` guaranteed by the database (BR-08 / NFR-08) |
| `messages` | `conversation_id` FK, `sender_id` FK, text body, `created_at`, `client_message_id` with partial unique index per sender for NFR-09 idempotent retries |
| `moderation_action_types` / `moderation_actions` | Records admin unpublish/suspend actions with `admin_id`, target user/listing, mandatory `reason`, and timestamp (BR-13); owners can read reasons affecting them |

---

## 9. Seed Script & Demo Data

`scripts/seed.js` loads `seed/sample-apartments.json` (7 apartments in Goma with user-provided photos from `seed/photos/`):

- **Idempotent:** uses deterministic photo URL `/uploads/seed-<slug>.jpg` as the stable key inside a transaction (`SELECT ... FOR UPDATE`). First run prints `7 created, 0 updated`; every subsequent run prints `0 created, 7 updated` and never duplicates listings (verified by `seed.test.js`).
- **Non-destructive to user content:** never touches listings without `seed-*` photo URLs; photo cleanup never deletes `seed-*` or non-UUID files.
- **Runs inside a transaction** for DB changes; runs `node-pg-migrate up` first so it works on a brand-new empty database.
- **Creates demo owner:** `demo-owner@kwetu.local` with default local password `KwetuSeed123!` and `owner` role. **Change this password / set `SEED_OWNER_PASSWORD` and `SEED_OWNER_EMAIL` before any real deployment, and never run with the default demo password in production** (the script refuses to).

---

## 10. Testing

Tests use Node's built-in test runner (`node:test`) with `supertest`-free real HTTP calls against `createApp().listen(0)` and a real PostgreSQL test database.

```bash
# From repo root, start the dedicated test database (bound to 127.0.0.1:5511):
docker compose --profile test up -d kwetu-solution-db-test

# From backend/ (uses TEST_DATABASE_URL or TEST_DB_* from root .env, or Compose defaults without .env).
# Test suites automatically run migrations via runMigrations() in test-utils/helpers.js before testing:
cd backend
npm ci
npm test
npm audit
```

`test-utils/helpers.js` forces `process.env.NODE_ENV = "test"` and always sets `DATABASE_URL` to the **test** database (from `TEST_DATABASE_URL` or `TEST_DB_*`), overriding any dev `DATABASE_URL` in `.env`. Tests create uniquely-named `kwetu-test-<uuid>@example.com` users and clean up all rows they create.

| Test file | Coverage |
|---|---|
| `auth.test.js` | Registration fields, scrypt hash format, capital-letter rule & legacy lowercase login, duplicate email (409), generic login failure, session auth/logout revocation, security headers, CORS allowlist rejection, malformed JSON 400 vs unknown route 404 |
| `listings.test.js` | Neighborhood/property type reference data, publish-immediately rules, BR-02/BR-03 multi-field validation, ownership enforcement, filters, taken/available transitions, archive on DELETE, photo upload type/size limits (magic bytes, PNG extension preservation, 413 oversize, 400 non-image) |
| `messages.test.js` | BR-09 own-listing block, BR-11 auth requirement, BR-08 one conversation per seeker+listing, FR-26 ordered messages, NFR-05 participant-only privacy, FR-27 unread badge & read clear, NFR-09 `clientMessageId` retry idempotency & conflict, BR-07 taken/archived/suspended rules |
| `admin.test.js` | FR-33 admin-only visibility, FR-34/BR-13 unpublish with reason + owner reading reason, BR-14 suspend revoking sessions, blocking login, hiding listings, non-admin forbidden |
| `seed.test.js` | Seed loads all 7 apartments with photos and fixed property types, second run updates 0-created/7-updated with no duplicates, serves JPEG with `image/jpeg` and `nosniff` |
| `password.test.js` (unit) | scrypt uniqueness & params, legacy hash verification, tamper rejection, constant-time dummy verify, policy checks, JWT `HS256`/`iss`/`aud` enforcement, magic-byte detection, logger redaction |
| `security.test.js` | Rate limiter 429 + `Retry-After` + `RateLimit-Remaining`, login brute-force lockout per IP+email (neighbor account not locked out), SQL injection probes in filters, role enforcement & forged `alg:none` token rejection |
| `sql-safety.test.js` | Query-guard unit tests (arity, stacked `;`, NUL, object params, `withTransaction` guard), static zero-template-interpolation repository audit, live SQLi attacks on filters/auth/path IDs/`Robert'); DROP TABLE users; --` display names against PostgreSQL, frozen-map whitelist rejection, production env fail-fast tests (missing `DATABASE_URL`, missing/`*` `CORS_ORIGIN`, weak/placeholder JWT secret, `change_me` DB password) in isolated child processes |

Current status: **45 tests passing, 0 failures, `npm audit` 0 vulnerabilities.**

---

## 11. Production Deployment Checklist (Backend)

Full Render step-by-step (workspace `PrimeTek`, project `KWETU Solutions`, free PostgreSQL + GHCR images) is in root **[`README.md` §10.2](../README.md#102-render-setup-workspace-primetek-project-kwetu-solutions)**.

1. **HTTPS everywhere (NFR-04):** Render provides automatic HTTPS + HTTP→HTTPS redirect on `*.onrender.com` web service URLs. Set `TRUST_PROXY_HOPS` to match the proxy chain in front of Node: `2` when browser traffic traverses Render's load balancer **and** the frontend Nginx proxy, `1` when calling the backend directly via Render's load balancer only.
2. **Strong secrets & fail-fast env guards:** `backend/docker-entrypoint.sh` runs migrations then starts the server; `env.js` **refuses to boot in production** unless `DATABASE_URL` (with non-`change_me` password), strong `AUTH_API_JWT_SECRET_KEY` (≥32 random chars, no dev placeholders), and non-empty, non-`*` `CORS_ORIGIN` are all set. Generate JWT secret: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
3. **Database connection & SSL:** on Render use the **Internal Database URL** with `DATABASE_SSL=false` (private network). Only set `DATABASE_SSL=true` (encrypted TLS without CA pinning) or `DATABASE_SSL=require` (CA-verified TLS) when connecting via the **External Database URL** from outside Render.
4. **Database exposure:** never publish PostgreSQL on `0.0.0.0` (local Compose binds DB ports to `127.0.0.1`). Configure automated DB backups and export data before Render Free PostgreSQL's 30-day expiry.
5. **Uploads persistence & size:** on VPS/Docker mount a persistent volume at `/app/uploads` and keep reverse-proxy `client_max_body_size` above `MAX_PHOTO_BYTES` per photo. On Render's **Free** web plan the filesystem is ephemeral (uploads reset on redeploy/recreation — see root README §10.2 note; attach a paid persistent disk or object storage for permanent production photo retention).
6. **Health & tests:** healthcheck hits `/api/health`; DB readiness is exposed at `/api/health/db`. CI (`.github/workflows/docker-publish.yml`) builds and verifies the full Compose stack before publishing `ghcr.io/<owner>/kwetu-backend` to GHCR. Run `npm test` (45 tests) and `npm audit` before deploying. `docker-entrypoint.sh` validates `env.js` **before** running migrations, so invalid production env exits immediately with a clear `Configuration error: ...` message without connecting to or modifying your database.

---

## 12. MVP Scope & Known Gaps (Honest Status vs Project Definition v1.1)

Implemented MVP features map to **FR-01, FR-02, FR-03, FR-06, FR-07–FR-11, FR-13–FR-15, FR-18, FR-19, FR-24–FR-27, FR-30, FR-33, FR-34** (API + backend behavior; FR-12 archive exists as `DELETE /api/listings/:id`, whose Phase 2 UI warning flow is in the frontend).

Not implemented in this MVP (per Project Definition release plan or noted gap):

- **Phase 2 items:** account recovery (**FR-04**), profile editing (**FR-05**), dedicated archive-warning modal flow (**FR-12**), price sorting (**FR-16**), free-text neighborhood search (**FR-17**; exact neighborhood filter is implemented), favorites (**FR-21–23**), email notifications (**FR-28**), closing conversations read-only (**FR-29**), reporting abusive messages (**FR-31**) or listings (**FR-32**), and admin pre-approval queue (**FR-35** — D-03 explicitly chose *publish immediately* for MVP, with post-publish admin unpublish **FR-34**).
- **Phase 3 items:** nightly cost estimator (**FR-20**), testimonials (**FR-38** — never fake testimonials), SMS/WhatsApp notifications, structured minimum-nights attribute (D-07: minimum stay conditions belong in `description` for MVP), tiered long-stay rates (D-08: negotiated in inbox).
- **Privacy / account deletion (NFR-06 gap to close before public launch):** we collect minimal personal data (display name, email, salted password hash — **no public phone number**, contact stays in the inbox per A-11/BR-12). **Self-service account deletion is not yet implemented.** Before a public production launch under NFR-06, add a `DELETE /api/me` flow (anonymizing or removing personal data while preserving referential integrity/moderation audit rows).
- **Localization (NFR-12):** interface strings are currently written inline in the React components rather than centralized in a dictionary module; French/Swahili localization remains planned under decision D-02 (English for MVP).
- **Out of system scope (D-11):** payments, deposits, and booking are handled outside Kwetu Solution.
