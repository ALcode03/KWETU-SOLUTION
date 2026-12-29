# Kwetu Solution

Web platform connecting people looking for a place to stay in **Goma** (residents seeking housing and visitors/tourists) with **local property owners** — built to *Project Definition and System Analysis v1.1* (`Docs/Project Definition.pdf`).

- **Backend:** Node.js 22 LTS + Express 5 + PostgreSQL 16, layered architecture, salted `scrypt` passwords, revocable JWT sessions, magic-byte-checked photo uploads. → **[`backend/README.md`](backend/README.md)**
- **Frontend:** React 18 + Vite 8 single-page app served by Nginx (which also proxies `/api` and `/uploads`). → **[`frontend/README.md`](frontend/README.md)**
- **Infrastructure:** Docker & Docker Compose v2 (canonical file: root `docker-compose.yml`).

Core product rules from the specification:
- **One account, two capabilities (A-04):** registering creates a user with both `seeker` and `owner` roles, so a user can browse/message *and* publish listings. `admin` is **never** self-assignable.
- **Publish immediately (D-03, BR-06):** new listings go live immediately as `published`; administrators moderate after the fact by unpublishing listings or suspending accounts **with a recorded reason** that owners can read (FR-33/34, BR-13/14).
- **Contact inside the inbox (A-11, BR-12):** no public phone numbers; communication happens through in-app conversations. One conversation per seeker per listing (BR-08); existing conversations stay readable when a listing is marked taken, while new ones are blocked (FR-30/BR-07).
- **Prices in USD (A-02, BR-05):** cards show `from $X` for a daily rate, `Long stay: ask the owner` when only long stay is offered, or a combination; long-stay terms are negotiated in the conversation (D-08). Payments and deposits stay outside the system (D-11).

---

## 1. Quick Start on a Fresh Clone (Docker, Zero Setup)

### Prerequisites
- **Docker Desktop** (or Docker Engine) running, with **Docker Compose v2+** (`docker compose version`).
- **Node.js is NOT required on your machine** to run with Docker — Node 22 runs inside the containers.

### Run it

From the repository root:

```sh
docker compose up --build
```

That's it. **You do not need a `.env` file.** Compose provides working local defaults, the backend waits for PostgreSQL to become healthy, applies all database migrations automatically, and starts as the unprivileged `node` user.

Once started, open:

| What | URL |
|---|---|
| **Web app (React via Nginx)** | **http://localhost:6080** |
| API health (through Nginx) | http://localhost:6080/api/health |
| Database health (through Nginx) | http://localhost:6080/api/health/db |
| Direct backend API (host port) | http://localhost:5000/api/health |

Stop everything (keeping your database and uploaded photos in named volumes):

```sh
docker compose down
```

> **Never run `docker compose down -v` unless you intentionally want to delete all local database and uploaded photo data.** Without `-v`, all data survives restarts and rebuilds.

### Load the 7 sample Goma apartments (optional, idempotent)

On a fresh database, neighborhoods and listings start empty until you create them or run the seed. To load 7 realistic sample apartments with local photos:

```sh
# Option 1: run once inside the running backend container (recommended)
docker compose exec backend npm run seed

# Option 2: load automatically on container startup (safe to re-run — never creates duplicates)
RUN_SEED=true docker compose up -d
```

Seed prints `7 created, 0 updated` the first time and `0 created, 7 updated` afterwards, updating existing seed rows in place without touching listings you created yourself.

**Demo owner credentials (local/demo databases only):**
- Email: `demo-owner@kwetu.local`
- Default password: `KwetuSeed123!` (override with `SEED_OWNER_PASSWORD`)
- ⚠️ **Security guard:** when `NODE_ENV=production`, the seed script **refuses to run with this default password** — you must set a strong custom `SEED_OWNER_PASSWORD` (and `SEED_OWNER_EMAIL`) or keep `RUN_SEED=false`. Do not use demo credentials on a public deployment.

### Granting administrator access

There is intentionally **no public "become admin" registration**. To promote an existing trusted account to administrator in a local database:

```sh
docker compose exec kwetu-solution-db-dev \
  psql -U developer -d kwetu_solution_db_dev \
  -c "INSERT INTO user_roles (user_id, role_id) SELECT u.id, r.id FROM users u, roles r WHERE u.email = 'you@example.com' AND r.name = 'admin' ON CONFLICT DO NOTHING;"
```

(If you changed `DEV_DB_USER`/`DEV_DB_NAME` in `.env`, substitute those values. If you ran `npm run dev` on the host DB instead, run `psql "$DATABASE_URL" -c ...`.) The promoted user should log out and log back in to refresh their session.

---

## 2. Default Services, Optional Profiles, and Ports

`docker-compose.yml` starts **only the 3 services needed to run the app** by default. Test database, local prod-like database, and pgAdmin are behind Compose **profiles** so a fresh clone never fails from unnecessary port bindings:

| Service name (in `docker-compose.yml`) | Profile | Container-internal port | Default host mapping | Persistent named volume | Purpose |
|---|---|---|---|---|---|
| `kwetu-solution-db-dev` | *(default)* | PostgreSQL `5432` | `127.0.0.1:5533` | `pg_data_dev` (`kwetu_pg_data_dev`) | Development database (bound to loopback only) |
| `backend` | *(default)* | Node `5000` | `5000` (or `BACKEND_PORT`) | `kwetu_uploads` (`kwetu_kwetu_uploads`) at `/app/uploads` | REST API (non-root `node` process, healthchecked) |
| `frontend` | *(default)* | Nginx `80` | `6080` | none (built static assets in image) | React SPA + `/api` & `/uploads` reverse proxy |
| `kwetu-solution-db-test` | `test` | PostgreSQL `5432` | `127.0.0.1:5511` | `pg_data_test` (`kwetu_pg_data_test`) | Dedicated test database for `npm test` |
| `kwetu-solution-db-prod` | `prod` | PostgreSQL `5432` | `127.0.0.1:5522` | `pg_data_prod` (`kwetu_pg_data_prod`) | Local staging/prod-like DB only (not internet-exposed) |
| `pgadmin` | `tools` | pgAdmin `80` | `127.0.0.1:5050` | `pgadmin_data` (`kwetu_pgadmin_data`) | Optional database GUI |

Starting optional services (all service/container names are project-scoped — **no hardcoded `container_name`**, so multiple clones and Compose projects never collide on container names):

```sh
# Test database on 127.0.0.1:5511 (needed for backend npm test):
docker compose --profile test up -d kwetu-solution-db-test

# pgAdmin GUI on http://127.0.0.1:5050 (credentials from .env PGADMIN_EMAIL / PGADMIN_PASSWORD,
# defaults developer@example.com / change_me_pgadmin_password — local dev only):
docker compose --profile tools up -d pgadmin

# Local prod-like database (set a strong PROD_DB_PASSWORD in .env first):
docker compose --profile prod up -d kwetu-solution-db-prod
```

To clean up a service started with a profile, pass the same `--profile` flag to `docker compose --profile test stop kwetu-solution-db-test` (or `down`).

### Why changing ports NEVER breaks the app anymore

Two port types are deliberately **decoupled**:

1. **Container-internal ports are fixed**:
   - PostgreSQL inside every DB container always listens on **`5432`** (healthchecks and container `DATABASE_URL` always target port `5432` on the service DNS name, e.g. `kwetu-solution-db-dev:5432`).
   - Backend inside its container always listens on **`5000`** (`PORT: 5000` inside Compose), and Nginx always proxies to **`http://backend:5000`**.
2. **Host ports (what you open in your browser or map to your laptop) are configurable** via `.env` or shell environment variables:
   - `FRONTEND_PORT` (default `6080`) → host port for the web app (`http://localhost:${FRONTEND_PORT}`).
   - `BACKEND_PORT` (falls back to `PORT`, default `5000`) → host port published for the backend API container.
   - `DEV_DB_PORT` (`5533`), `TEST_DB_PORT` (`5511`), `PROD_DB_PORT` (`5522`), `PGADMIN_PORT` (`5050`) → host ports on **`127.0.0.1` only**.

So even if host port `5000` or `6080` or `5533` is already taken on a teammate's computer, setting `BACKEND_PORT=5005 FRONTEND_PORT=7080 DEV_DB_PORT=5543 docker compose up -d` works cleanly — **Nginx and container-to-database connections keep working** because internal ports never change.

> **Note on `env_file`:** the backend service intentionally does **not** load the entire root `.env` into its container environment. Compose injects an explicit allowlist of variables and constructs a container-correct `DATABASE_URL` pointing to `kwetu-solution-db-dev:5432` (not `127.0.0.1`, which inside a container means the container itself). It also never leaks unrelated secrets such as `PGADMIN_PASSWORD` or `PROD_DB_PASSWORD` into the API container.

---

## 3. Root Causes & Fixes for the Reviewed Fresh-Clone Bugs

We reproduced a clean checkout in an isolated folder **without `.env`** and with fresh Docker volumes (`docker compose -p kwetu-verify up -d --build`) and verified registration, login, photo upload listing creation, seeding, and UI behavior end to end. Here is how the reported symptoms map to root causes and permanent fixes:

| Reported symptom | Root cause | Permanent fix in this repo |
|---|---|---|
| **"Database port not available" on fresh clone until editing port** | Hardcoded `container_name`s clashed with any existing containers from older runs or other clones; `test`, `prod`, and `pgAdmin` all started by default and tried to bind host ports (`5511`, `5522`, `5050`, plus old custom mappings like `5533`); `env_file` injected host-oriented settings into containers. | Removed **all** `container_name` entries (Compose namespaces by project name, e.g. `kwetu-...`, `kwetu-verify-...`); removed `env_file`; moved `test`, `prod`, and `pgadmin` behind **profiles** so default startup binds only 3 ports; bound every DB and pgAdmin port to **`127.0.0.1`** only; fixed internal DB port to `5432` and exposed configurable **host-only** ports (`DEV_DB_PORT`, `TEST_DB_PORT`, `PROD_DB_PORT`, `PGADMIN_PORT`). |
| **Changed port and then things broke / couldn't connect** | Changing `PORT` previously changed the container's own listen port while Nginx still proxied to hardcoded `backend:5000` (or Vite proxied to stale `localhost:5000`). Also `DATABASE_URL` in `.env` (with `127.0.0.1`) was pushed into the container via `env_file`, pointing the container at itself. | Container `PORT` is pinned to `5000` (`environment.PORT: 5000`), Nginx `proxy_pass http://backend:5000` never changes, backend `DATABASE_URL` inside Compose always targets `kwetu-solution-db-dev:5432`, and `vite.config.js` reads proxy target from `BACKEND_URL` or `PORT` dynamically via `loadEnv` (OS-safe paths). |
| **Registration worked, but creating a listing threw an error** | Three real-world causes: **(a)** modern phone photos (often 4–15 MB) exceeded the 5 MB server limit (`413 upload_error`), and iPhone `.HEIC` photos are not valid JPEG/PNG/WebP (`400 upload_error`); **(b)** if a user changed `PORT` to fix the DB/backend port conflict, Nginx/Vite could no longer reach the API during multipart upload, or root-owned upload volumes from an older container caused `EACCES` permission errors once containers changed; **(c)** old `node_modules` copied from Windows or stale frontend builds causing mismatches. | **(a)** Browser-side **photo compression** (`frontend/src/imageCompression.js`) resizes/re-encodes photos to JPEG (≤1920px, under 5 MB) before upload — verified compressing a **73.7 MB** photo to **1.0 MB** and publishing via the UI; clear iPhone HEIC guidance ("Most Compatible") when the browser cannot decode HEIC; selected-file list with sizes and individual Remove buttons; **all typed form values preserved on error** with a **Retry** button (FR-08/09/NFR-03). **(b)** Port decoupling (above); `docker-entrypoint.sh` `chown -R node:node /app/uploads` fixes ownership on pre-existing named volumes, then runs server as `node` (uid 1000). **(c)** `.dockerignore` excludes local `node_modules`/`dist` from Docker build context; multi-stage builds run clean `npm ci`. |
| **Old databases already existed locally with different passwords/ports** | Changing `POSTGRES_PASSWORD` in `.env` does **not** change the password on an *already initialized* Postgres volume (`pg_data`), causing auth failures against old volumes. | Documented below; credentials in Compose match the existing volume's env vars (`DEV_DB_USER`/`DEV_DB_PASSWORD` from `.env` if present). To reset a broken local dev DB intentionally, stop the project and remove **only** that volume (`docker volume rm kwetu_pg_data_dev`) — never on a database holding data you want to keep. |

---

## 4. Environment Configuration (`.env` — Optional Locally)

Copy `.env.example` to `.env` **only** if you want to customize ports, credentials, or secrets:

```sh
cp .env.example .env
```

`.env` is gitignored (`.env.*` ignored except `.env.example` — **never commit real secrets**). For direct host execution (`npm run dev`, `npm test`), `backend/src/config/env.js` loads `backend/.env` first and then the root `.env` (never overriding variables already set in your shell or by Compose).

Full variable tables with defaults and production requirements are documented in:
- **[`backend/README.md` §4](backend/README.md#4-environment-variables)**
- **[`frontend/README.md` §6](frontend/README.md#6-environment-variables--dev-proxy-viteconfigjs)**

Key local values to know:
- **Compose's local JWT default** is used outside production only. Before deploying with `NODE_ENV=production`, set a strong random `AUTH_API_JWT_SECRET_KEY` (≥32 chars) in `.env` or your host's secret manager:

  ```sh
  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
  ```

- **Note on `POSTGRES_PASSWORD` and existing volumes:** Postgres reads `POSTGRES_USER`/`POSTGRES_PASSWORD`/`POSTGRES_DB` only when a data volume is *first initialized*. If a named volume already exists, changing `*_DB_PASSWORD` in `.env` makes the client connect with the new password while the server still expects the old one. Keep `*_DB_PASSWORD` consistent with your existing volume (or reset the local volume intentionally if its data is disposable).

---

## 5. Running Outside Docker (Optional Local Development)

For running the app with hot reload directly on your machine while databases run in Docker:

### Prerequisites
- **Node.js ≥ 22** on your PATH (`node -v`) — both `backend/package.json` and `frontend/package.json` declare `"engines": { "node": ">=22" }` and both Dockerfiles use `node:22-alpine` so local and container versions match.
- `npm` and a PostgreSQL 16 database reachable from your machine.

### Steps

```sh
# 1. Start the dev and test databases in Docker (optional — skips app containers)
docker compose up -d kwetu-solution-db-dev
docker compose --profile test up -d kwetu-solution-db-test

# 2. Configure root .env (cp .env.example .env) so DATABASE_URL points to 127.0.0.1:5533
#    (matching DEV_DB_PORT) and PORT is free on your host (default 5000).

# 3. Backend on host (http://localhost:5000)
cd backend
npm ci
npm run migrate
npm run seed        # optional sample apartments
npm run dev         # node --watch src/server.js

# 4. Frontend dev server in a second terminal (http://localhost:5173, HMR)
cd frontend
npm ci
npm run dev         # proxies /api and /uploads to http://127.0.0.1:${PORT} (or BACKEND_URL)
```

If your host port `5000` is already occupied by a Docker backend (`BACKEND_PORT=5005`), point the Vite dev proxy at it with `BACKEND_URL=http://127.0.0.1:5005` (shell environment or `.env`).

### Testing from your phone on the same Wi-Fi

- **Using Docker (recommended):** open `http://<your-computer-LAN-IP>:6080` on the phone (e.g. `http://172.20.10.7:6080` — find your IP with `ipconfig` / `ip addr`). The SPA calls relative `/api` URLs on that same origin and Nginx proxies internally.
  - Outside production (`NODE_ENV=development`), backend CORS also allows private LAN origins (`192.168.*`, `10.*`, `172.16–31.*`, `127.0.0.1`, `localhost`) if you ever connect cross-origin.
  - If the phone cannot connect, check Windows/macOS firewall allows inbound TCP on port `6080` on private networks.
- **Using Vite dev server:** Vite is configured with `server.host: true`, so `http://<your-LAN-IP>:5173` works and Vite proxies `/api` to the backend server-side.

---

## 6. Testing, Builds, and Dependency Audits

### Backend automated tests (39 tests)

Tests use Node's built-in `node:test` runner against real HTTP servers on ephemeral ports and a real PostgreSQL test database. They **never** touch the dev database: `test-utils/helpers.js` forces `NODE_ENV=test`, points `DATABASE_URL` at the test database (`TEST_DATABASE_URL` or `TEST_DB_*` from `.env`, or fresh-clone defaults `tester:change_me_test_password` at `127.0.0.1:5511/kwetu_solution_db_test`), and `env.js` refuses any test database whose name lacks `"test"`.

```sh
# From repo root — start the dedicated test database (127.0.0.1:5511):
docker compose --profile test up -d kwetu-solution-db-test

# Run the full test suite from backend/ (test files automatically apply migrations first):
cd backend
npm ci
npm test
npm audit
```

(You can also apply migrations manually on the host with `npm run migrate`, which uses `scripts/migrate.js` to read `backend/.env` / root `.env` / `DEV_DB_*` defaults without needing `export`.)

Coverage spans authentication, password policy + legacy hash compatibility, security headers & CORS allowlist, malformed JSON vs 404 routing, listing CRUD/validation/ownership/filters/availability/archive, magic-byte & size-limited photo uploads, messaging rules & participant privacy & unread badges & `clientMessageId` idempotent retries, admin moderation & session revocation, seed idempotency, scrypt/JWT unit tests, and security tests (rate-limit 429 + `Retry-After`, login brute-force lockout, SQL injection probes, forged token rejection). See [`backend/README.md` §10](backend/README.md#10-testing).

### Frontend production build check

```sh
cd frontend
npm ci
npm run build     # Vite production bundle → frontend/dist
npm audit
```

Current status: **backend `npm audit` = 0 vulnerabilities**, **frontend `npm audit` = 0 vulnerabilities**, **39/39 backend tests passing**, frontend production build succeeds.

---

## 7. Security Overview (Post-Audit Hardening)

The backend was reorganized from flat modules into a clean layered architecture (`routes` → `controllers` → `services` → `repositories`, with dedicated `middleware`, `validation`, `db`, `config`, and `utils` layers — full tree and request flow diagrams in [`backend/README.md`](backend/README.md#2-architecture-overview-how-a-request-flows)).

Key protections now in place:

- **Passwords & sessions (NFR-04):** `crypto.scrypt` (`N=32768, r=8, p=1`, random 16-byte salt) with `timingSafeEqual` comparison and constant-time dummy verification on unknown emails. Registration requires **8–128 characters and at least one capital `A–Z`** (matching live frontend checklist + Show/Hide toggle + Caps Lock hint); existing legacy lowercase hashes still log in. Sessions have expiry and a server-side `user_sessions` record checked **on every request** — logout and account suspension revoke access immediately.
- **JWT hardening:** algorithm pinned to `HS256` only (blocks `alg: none` / algorithm confusion), fixed `issuer` and `audience`, expiry, session ID binding. Production refuses to boot with missing/weak/placeholder `AUTH_API_JWT_SECRET_KEY` (`isWeakSecret`).
- **SQL injection prevention:** 100% parameterized queries (`$1, $2, ...`); dynamic status-table lookups restricted to a frozen 4-table whitelist. Verified with SQLi test payloads.
- **Authorization & IDOR protection (NFR-05):** server-side `requireRole` + per-resource ownership/participant checks on every protected route; non-participants receive `404` (no ID enumeration); no public admin registration.
- **Upload security (NFR-07):** Multer 5 MB per-file and 6-photo limits, magic-byte verification (JPEG/PNG/WebP only — client MIME/extension ignored), random UUID filenames written with exclusive `wx` flag, non-UUID/seed files never deleted by cleanup, seed path-traversal guards, and hardened `/uploads` headers (`nosniff`, sandbox CSP, `Cross-Origin-Resource-Policy`).
- **XSS / CSRF / clickjacking / headers:** React auto-escaping (no `dangerouslySetInnerHTML`), Bearer-token auth (no ambient cookie CSRF), strict CORS allowlist (never reflects arbitrary origins; production only uses `CORS_ORIGIN`), `X-Frame-Options: DENY` + CSP `frame-ancestors 'none'`, `nosniff`, `Permissions-Policy`, `Referrer-Policy`, HSTS on HTTPS production requests, `x-powered-by` and Nginx `server_tokens` hidden, strict SPA `script-src 'self'` CSP in Nginx.
- **Rate limiting & body limits:** global API limit (600/min/IP), registration limit (30/15min/IP), login limit (10/15min/IP+email — blocks credential stuffing without locking other users from the same Wi-Fi), `Retry-After` + `RateLimit-*` headers, `trust proxy` set from `TRUST_PROXY_HOPS` so spoofed `X-Forwarded-For` cannot bypass limits, JSON body capped at `256kb`.
- **Data integrity & reliability:** DB constraints for single availability status and unique `(seeker, listing)` conversations (NFR-08), transactional writes with rollback + file cleanup, `client_message_id` unique index for idempotent message resend (NFR-09), graceful shutdown draining connections.
- **Containers & secrets hygiene:** non-root server process (`su-exec node`, uid 1000) after startup volume `chown`, minimal runtime image (`npm ci --omit=dev`, no dev dependencies in backend image; multi-stage frontend with only static files in Nginx), all DB/pgAdmin ports bound to `127.0.0.1`, explicit environment allowlist per container (no `env_file` sprawl), logger secret redaction (DB passwords and JWTs stripped from log strings), `requestId` correlation, and sanitized error responses (`invalid_json` 400 for malformed JSON, mapped PG codes, never stack traces).

---

## 8. Architecture at a Glance

```text
┌──────────────────────────────────────────────────────────────────┐
│ Docker Compose network: kwetu-solution-network (bridge)          │
│                                                                  │
│  Browser ──http://localhost:6080──▶ frontend (Nginx :80)         │
│                                      │                           │
│                          proxy_pass  │ http://backend:5000       │
│                                      ▼                           │
│                           backend (Node 22, user `node` :5000)   │
│                             │            │                       │
│                 pg Pool     │ SQL ($1…)  │ read/write JPEG/PNG   │
│                             ▼            ▼                       │
│              kwetu-solution-db-dev    kwetu_uploads volume       │
│                 (Postgres 16 :5432)   (/app/uploads)             │
│                             │                                    │
└─────────────────────────────┼────────────────────────────────────┘
                              │
              127.0.0.1:${DEV_DB_PORT:-5533} (host loopback only)
```

Backend internal layering:

```text
HTTP → middleware (requestContext, securityHeaders, cors, rateLimit, auth, uploadService)
     → routes → controllers → validation + services → repositories (parameterized SQL) → PostgreSQL
```

Full directory trees, responsibility rules, and step-by-step request traces:
- **Backend:** [`backend/README.md`](backend/README.md) (sections 2 & 3)
- **Frontend:** [`frontend/README.md`](frontend/README.md) (sections 2 & 3)

---

## 9. Project Definition v1.1 — Requirement Status (MVP vs Later Phases)

Status is stated honestly against `Docs/Project Definition.pdf` (v1.1) section 4 and 5:

### Implemented in MVP

| Area | Requirements covered |
|---|---|
| Accounts & access | **FR-01** register (email + password + display name; `seeker` + `owner` roles), **FR-02** login/logout, **FR-03** duplicate email refused with clear message, **FR-06** role restrictions (visitor / seeker / owner / admin), sessions expire & are revocable |
| Listing management (owner) | **FR-07** create with neighborhood, fixed property type, offer, description, ≥1 photo; **FR-08** BR-02/BR-03 validation with specific messages and form values kept; **FR-09** photo type/size limits with upload failure reported without losing form data; **FR-10** edit own listing; **FR-11** mark taken/available; **FR-13** owner dashboard with publication status, availability, unread count. *(Backend also archives via `DELETE` without deleting conversation history.)* |
| Browsing & comparing | **FR-14** listing cards (photo, neighborhood, type, price/long-stay notice BR-05, availability; favorites excluded as Phase 2), **FR-15** filters by property type, availability, neighborhood, offer (combinable), **FR-18** clear no-match message + clear filters, **FR-19** listing detail page with all info and contact action (visitor asked to log in and returned via safe `next` path) |
| Messaging | **FR-24** logged-in user starts conversation on available listing (BR-11, BR-09 own-listing block), **FR-25** one conversation per seeker+listing (BR-08), **FR-26** ordered stored messages with timestamps, **FR-27** inbox with listing context & unread indicator cleared on read, **FR-30** no new conversations on taken/archived/suspended-owner listings while existing stay readable |
| Moderation & admin | **FR-33** admin sees and opens all listings and accounts, **FR-34** admin unpublishes listing or suspends account with mandatory reason (BR-13), suspension revokes sessions & hides listings & blocks login (BR-14), affected users can read recorded reasons (`/api/me/moderation-actions`) |
| Informational | **FR-36** welcome page with headline, tagline, button to listings, and why-Kwetu section (plus the automatic 5-photo Goma hero slideshow), **FR-37** footer with contact & about on every page |

### Non-functional requirements (NFR) status

- **Met / implemented:** NFR-01 (mobile-first, verified at 360 px and down to 320 px), NFR-02 (browser photo compression + `loading="lazy"` images + gzip/caching), NFR-03 (error banners with Retry, no blank screens, form data preserved), NFR-05 (server-side role/ownership checks everywhere), NFR-07 (client & server validation, magic-byte upload limits, escaped text & strict CSP), NFR-08 (DB integrity constraints for statuses & conversation uniqueness), NFR-09 (failed messages shown with Retry send + `clientMessageId` idempotency), NFR-10 (layered maintainable backend, single `ListingCard` component, Git history), NFR-11 (modern Chrome/Edge/Firefox/Safari), NFR-13 (labels, alt text, keyboard-accessible Show/Hide & menu controls, ARIA states).
- **Partial / requires deployment or follow-up:**
  - **NFR-04 (HTTPS):** salted hashes + expiring sessions are implemented and HSTS is emitted on secure production requests, **but HTTPS certificates/TLS termination must be configured at the production reverse proxy or hosting platform**. HTTP on `localhost` is for development only.
  - **NFR-06 (privacy / account deletion):** minimal data collected and **no public contact/phone details** (A-11/BR-12) — however **self-service account deletion is not yet implemented**. Implement `DELETE /api/me` (anonymization or deletion of personal data preserving moderation audit integrity) before a public production launch.
  - **NFR-12 (localization readiness):** MVP UI is English (D-02); text is currently inline in JSX components rather than extracted into one shared translation dictionary. Centralizing strings is recommended before adding French in Phase 2.

### Explicitly NOT implemented (later releases per spec — not MVP bugs)

- **Phase 2:** **FR-04** account recovery, **FR-05** profile editing, **FR-12** dedicated owner archive-warning modal flow (API archive works; spec marks FR-12 Phase 2), **FR-16** price sort, **FR-17** free-text neighborhood search (exact neighborhood filter works), **FR-21–23** favorites, **FR-28** email notifications, **FR-29** closing conversations read-only, **FR-31** reporting abusive messages, **FR-32** reporting listings, **FR-35** pre-approval queue (D-03 selected *publish immediately* for MVP).
- **Phase 3:** **FR-20** stay-cost estimator, **FR-38** testimonials (none shown because only real testimonials may be shown — no fake content), SMS/WhatsApp notifications, structured minimum-nights attribute (D-07: stated in `description` for MVP), tiered long-stay pricing (D-08: negotiated in inbox).
- **Outside scope (D-11):** payments, deposits, and booking.

---

## 10. Deployment Preparation (Before Going Live)

Deployment is intentionally done **after** completing these checks and choosing a hosting target:

1. **Choose hosting topology:**
   - **Single VPS with Docker Compose + Caddy or Nginx TLS proxy** (simplest for this stack): run `frontend` and `backend` with persistent volumes `pg_data` (or external DB) and `kwetu_uploads`, and put a TLS-terminating reverse proxy with Let's Encrypt in front of `frontend`. Alternatively replace the frontend `server` block with port `443` and certificates mounted read-only.
   - **Cloud platform / PaaS + managed PostgreSQL:** build `backend/Dockerfile` as the API service (set `UPLOADS_DIR` to a persistent mounted disk/volume, `PORT` respected — note `backend/Dockerfile` listens on `PORT` env which Compose pins to `5000`), serve the frontend on any static host behind the same domain (or keep Nginx proxying `/api` and `/uploads`), and point `DATABASE_URL` at the managed PostgreSQL with TLS.
2. **Enforce HTTPS everywhere (NFR-04):** obtain a valid TLS certificate, redirect HTTP → HTTPS, set `TRUST_PROXY_HOPS` to match your proxy chain (`1` for one Nginx/Caddy proxy in front of Node).
3. **Generate and set production secrets** (via environment/secret manager — **not** committed `.env` files):
   - `NODE_ENV=production`
   - `AUTH_API_JWT_SECRET_KEY` = 48 random bytes hex (strong, unique — app refuses weak ones)
   - `DATABASE_URL` with strong password to your production DB
   - `CORS_ORIGIN=https://yourdomain.org` (exact origin only)
   - `RUN_SEED=false` (unless intentionally loading demo apartments with a strong custom `SEED_OWNER_PASSWORD` and `SEED_OWNER_EMAIL` — never the default password)
   - Remove unused placeholder variables (`API_KEY`, `MESSAGE_ENCRYPTION_KEY`) from any deployment secrets list — the current application code does not read them (message confidentiality in MVP relies on access control, not end-to-end encryption).
4. **Database safety & backups:** never expose Postgres publicly on `0.0.0.0`; restrict DB port to private networking/loopback; configure automated backups (`pg_dump` or managed snapshots) and test restoring once. Remember `docker compose down` without `-v` keeps volumes safe; never run `down -v` in production.
5. **Persistent uploads:** ensure `/app/uploads` is a persistent volume/disk (`kwetu_uploads`) so user photos survive container redeployments; keep proxy `client_max_body_size` ≥ per-photo limit (currently `32m` in Nginx vs 5 MB per photo).
6. **Close launch-blocking gaps:** review NFR-06 account deletion and complete the **ACT-002 validation interviews** (below) before public launch.

---

## 11. Project Documentation & Validation Plan (ACT-002)

- Requirements, business rules, actors, and release scope: [`Docs/Project Definition.pdf`](Docs/Project%20Definition.pdf) (v1.1).
- Architecture, class model, database, state, sequence, and wireframe diagrams: `Docs/` (`*.drawio` and `*.jpg` files).
- Sprint planning/review/retrospective records: `Docs/resources/Management/` and `Docs/Management/Records/sprints/`.
- **ACT-002 user validation still to complete:** Project Definition §1.6 requires real user interviews to validate hypotheses H-01 to H-08 before locking v1.2 assumptions:
  - Target sample (per `ACT-002-interview-questionnaire.md`): **more than 5 respondents per group — at least 6 owners/landlords, 6 resident seekers, and 6 visiting tourists (≥18 interviews total)**. This exceeds the PDF §1.6 proposed minimum of 5 owners and 5 seekers/tourists combined. Interviews must be real conversations with real people (20–30 min each, French/Swahili/English, recorded in English, no phone numbers/emails collected), never simulated answers.
  - Questionnaire to use: [`Docs/resources/Management/ACT-002-interview-questionnaire.md`](Docs/resources/Management/ACT-002-interview-questionnaire.md).
  - Record actual answers per hypothesis and log any contradiction as a finding to update assumptions/decisions (Section 1.6 and Section 9 risk R-07). The app itself supports seed sample data (`npm run seed`) for demos, which is separate from interview findings.
