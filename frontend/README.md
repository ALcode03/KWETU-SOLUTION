# Kwetu Solution — Frontend

Single-page application (SPA) for **Kwetu Solution** (Goma accommodation platform, *Project Definition v1.1*).
Mobile-first React interface for visitors, seekers, owners, and administrators, served in production by **Nginx** which also reverse-proxies `/api` and `/uploads` to the backend container.

---

## 1. Technology Stack

| Piece | Version / Choice | Notes |
|---|---|---|
| Runtime (build & local dev) | **Node.js 22 LTS** (`engines.node >= 22`, `node:22-alpine` in Docker) | Same Node major version as `backend/Dockerfile` |
| UI library | **React 18** (`react ^18.3.1`, `react-dom ^18.3.1`) | Functional components + hooks only |
| Routing | **React Router 7** (`react-router-dom ^7.18.8`) | `BrowserRouter` with protected routes and safe redirect `next` param |
| Build tool / dev server | **Vite 8** (`vite ^8.4.6`, `@vitejs/plugin-react ^6.4.0`) | Fast HMR dev server; hashed production bundles in `dist/` |
| Production web server | **Nginx** (`nginx:stable-alpine` in Docker) | Serves SPA static files with fallback to `index.html`, proxies API & uploads to `backend:5000`, gzip, caching, security headers |
| Styling | Plain CSS with design tokens (`src/styles.css`) | No heavy CSS framework; custom properties in `:root`, responsive media queries |

`npm audit` reports **0 known vulnerabilities**.

---

## 2. Directory Structure (and What Lives Where)

```text
frontend/
├── Dockerfile                    # Multi-stage build: node:22-alpine builds dist/ → nginx:stable-alpine serves it
├── nginx.conf                    # Production Nginx config: SPA fallback, /api & /uploads reverse proxy,
│                                 # gzip, cache policy, CSP & security headers, 32 MB body cap for photos
├── vite.config.js                # Vite config: React plugin, dev/preview server host=true, proxy to backend
│                                 # target resolved from BACKEND_URL or root .env PORT (loadEnv, OS-safe path)
├── package.json                  # Scripts (dev, build, preview), React 18 / Router 7 / Vite 8 deps, engines >=22
├── index.html                    # HTML entry (loads /src/main.jsx module; no inline scripts → strict script-src CSP)
├── public/
│   └── hero/                     # The 5 user-provided Goma photos used by the Home hero slideshow:
│       ├── goma-nyiragongo.jpg   # served as static files at /hero/<filename> (real user photos only)
│       ├── goma-city.jpg
│       ├── goma-congo.jpg
│       ├── goma-view-1.jpg
│       └── goma-view-2.jpg
└── src/
    ├── main.jsx                  # App bootstrap: mounts <App /> inside <AuthProvider> and <BrowserRouter>, imports styles.css
    ├── App.jsx                   # Route table (<Routes>) + layout shell (Header, <main>, Footer) + Protected wrapper
    ├── api.js                    # Fetch wrapper (api(), ApiError class, formatApiError(), newClientMessageId())
    │                             # Always calls relative '/api/...' — works behind Nginx, Vite proxy, and on LAN IPs
    ├── auth.jsx                  # AuthContext + useAuth() hook: token persistence in localStorage, user bootstrap on
    │                             # reload (/auth/me), login/register/logout actions, authed api() helper
    ├── components.jsx            # Reusable presentational & layout components:
    │                             #   Header (single-line responsive navbar + unread badge + mobile Menu dropdown)
    │                             #   Footer (contact & about on every page, FR-37)
    │                             #   ListingCard (one card for every listing, NFR-10, lazy-loaded photo, price/taken badge)
    │                             #   ErrorBanner (message + optional Retry button, NFR-03), Spinner, StatusBadge
    ├── heroSlides.js             # Hero slideshow configuration (src, alt text, focal position) for the 5 Goma photos
    ├── password.jsx              # Password UX module:
    │                             #   PasswordField (Show/Hide button, Caps Lock detection, labels/ARIA)
    │                             #   PasswordRequirements (live checklist: 8–128 chars + capital A–Z)
    │                             #   PASSWORD_PATTERN / PASSWORD_TITLE shared constants
    ├── imageCompression.js       # Client-side photo preparation (NFR-02, FR-09):
    │                             #   compresses/resizes images via <canvas> to JPEG (≤1920px, quality steps) before upload,
    │                             #   converts HEIC/PNG/WebP where browser-decodable, gives explicit iPhone HEIC guidance,
    │                             #   enforces max count & byte size locally, formats byte sizes for display
    ├── styles.css                # Global styles, layout containers, cards, forms, password components, responsive rules
    └── pages/                    # Screen-level components (one per route or related route group)
        ├── Welcome.jsx           # Home '/' — full-width auto-sliding hero background (5 Goma photos, automatic only),
        │                         # headline, tagline, CTA to /listings, "Why Kwetu Solution" section (FR-36, BR/UX prefs)
        ├── Listings.jsx          # '/listings' — filter bar (propertyType, availability, neighborhood, offer),
        │                         # result count, ListingCard grid, empty-state message + clear filters (FR-14/15/18),
        │                         # error banner with Retry (NFR-03)
        ├── ListingDetail.jsx     # '/listings/:id' — photo gallery, price/long-stay details, description, owner name,
        │                         # Contact owner action (asks visitor to log in with ?next= return path, BR-11),
        │                         # handles taken/unpublished states (FR-19, FR-30, BR-07)
        ├── Auth.jsx              # '/login' and '/register' — forms with PasswordField, client pre-check of password
        │                         # policy on register, field-level API error display while keeping typed values (FR-01/02/03)
        ├── Owner.jsx             # '/my-listings' (OwnerListings: dashboard with statuses, unread counts, availability
        │                         # toggle, edit, archive — FR-11/13) and '/my-listings/new' or '/my-listings/:id/edit'
        │                         # (ListingForm: full form kept in state on errors, photo compression preview/removal,
        │                         # per-photo limits, publish/save — FR-07/08/09/10)
        ├── Inbox.jsx             # '/inbox' (Inbox: conversation list, listing thumbnail, unread badges, FR-27) and
        │                         # '/inbox/:id' (ConversationThread: ordered messages, unread clear on read, send box,
        │                         # clientMessageId kept across retries → "Retry send" button resends idempotently, NFR-09)
        └── Admin.jsx             # '/admin' — admin-only dashboard (listings & accounts tabs, open any listing/account,
                                  # unpublish listing / suspend account with mandatory reason input — FR-33/34)
```

---

## 3. Application Flow (How Data & State Move)

### 3.1 Rendering & HTTP Flow in Production (Docker)

```text
User's browser (phone or laptop)
   │  http(s)://<host>:6080/
   ▼
Nginx (container `frontend`, listens on 80, published as ${FRONTEND_PORT:-6080})
   ├── Static assets (/assets/*.js, *.css, /hero/*.jpg, /uploads/...):
   │     /assets/*  → served from /usr/share/nginx/html with 1-year immutable cache
   │     /hero/*    → served from /usr/share/nginx/html (5 Goma photos), 404 if missing
   │     /uploads/* → proxy_pass http://backend:5000 (Express serves user photos from volume)
   ├── API calls (/api/*):
   │     proxy_pass http://backend:5000  (fixed container-internal port — never changes when host PORT changes)
   │     Sets X-Forwarded-For / X-Forwarded-Proto so Express rate limits & HSTS see the real client IP
   └── All other routes (/listings, /login, /inbox/3, ...):
         try_files $uri $uri/ /index.html → React Router renders the page on refresh or deep link
```

Because `api.js` always fetches **relative paths** (`fetch('/api' + path)`), the frontend works:
- on `http://localhost:6080` or `http://127.0.0.1:6080`,
- on a phone on the same Wi-Fi at `http://<laptop-LAN-IP>:6080` (e.g. `http://172.20.10.7:6080`),
- on any production domain behind HTTPS — **without rebuilding** and without CORS cross-origin requests.

### 3.2 Authentication Flow (`src/auth.jsx`)

1. On mount, `AuthProvider` reads `kwetu_session_token` from `localStorage`.
2. If present, it calls `GET /api/auth/me` with `Authorization: Bearer <token>` to load the fresh user profile, roles, and account status from the database. If the token is expired, revoked (logout or admin suspension), or invalid (`401`), it removes the token and resets to visitor state.
3. `login(email, password)` / `register(displayName, email, password)` call `/auth/login` or `/auth/register`, store the returned `token` in `localStorage` (and state), and set `user`.
4. `useAuth()` exposes `{ user, token, isAdmin, loading, login, register, logout, api }`.
   - `api` is a memoized helper pre-bound with the current `token` — pages call `api("/owner/listings")`, `api("/listings", { method: "POST", body: formData, isForm: true })`, etc.
5. `Protected` wrapper in `App.jsx`:
   - shows a `<Spinner />` while session is bootstrapping,
   - redirects anonymous users to `/login?next=<current-path>` (BR-11), and `Auth.jsx` only navigates back to **safe internal paths** (`value.startsWith("/") && !value.startsWith("//")` — prevents open-redirect phishing to `//evil.com`),
   - redirects non-admins away from `/admin` (`adminOnly` prop) — while the backend **also** enforces every role check on the server (NFR-05; UI hiding is never the security boundary).

### 3.3 Publishing a Listing (Photo Compression + Error Preservation)

Flow for `ListingForm` in `src/pages/Owner.jsx` + `src/imageCompression.js`:

1. Owner picks up to 6 images in the file input (`#listing-photos`). Input `accept` allows JPG/PNG/WebP plus iPhone HEIC extensions so mobile users can select their camera photos.
2. `handleFilesSelected` immediately runs `prepareListingPhotos(selected)`:
   - Rejects >6 photos before doing work with a clear count message.
   - Decodes each image via `createImageBitmap(..., { imageOrientation: "from-image" })` (with `<img>` fallback), respecting EXIF rotation.
   - Draws onto a `<canvas>` over a white background (so transparent PNGs don't turn black) and encodes JPEG with progressive quality/dimension attempts (`1920px @ 0.85` → `1600px @ 0.8` → `1280px @ 0.72`) until below the 5 MB server limit.
   - Keeps an already-tiny JPEG unchanged if re-encoding would bloat it.
   - If a file cannot be decoded (notably iPhone `.HEIC` in browsers without HEIC decoding), throws a clear, actionable error explaining *Settings → Camera → Formats → Most Compatible*.
3. UI displays compression stats (e.g. *"compressed from 73.7 MB to 1.0 MB"*), a list of prepared files with individual **Remove** buttons, and the running total photo count. Publish button is disabled while compression or saving is in progress.
4. On submit:
   - Client checks photo count (≥1 required when no kept existing photos, ≤6 total) and BR-03 offer rule (daily price or long-stay flag).
   - Builds `FormData` with `neighborhood`, `propertyType`, `dailyPriceUsd` (if given), `acceptsLongStay`, `description` (if given), `removePhotoIds` (edit mode), and each compressed photo appended as `photos` (`File` with `.jpg` filename and `image/jpeg` type).
   - Sends via `authedApi(isEdit ? "/listings/" + id : "/listings", { method, body: form, isForm: true })` (no manual `Content-Type` header — browser sets correct `multipart/form-data` boundary).
5. On validation/upload error (FR-08/FR-09/NFR-03):
   - **Form state is never reset** — neighborhood, price, description, and already-prepared files stay intact.
   - `ErrorBanner` displays all backend `details` messages (`formatApiError`) plus a **Retry** button (`formRef.current.requestSubmit()`).

> Verified in real Chromium: a **73.7 MB** generated phone photo compressed to **1.0 MB** and published successfully through Nginx, returning a working 1920px `.jpg` served from `/uploads/...`.

### 3.4 Messaging Reliability & Unread Indicator (NFR-09, FR-27)

- Starting a conversation from `ListingDetail.jsx` calls `POST /conversations` and navigates to `/inbox/:id`. Re-contacting about the same listing opens the existing thread (BR-08).
- Sending a message in `ConversationThread` (`Inbox.jsx`) keeps a single `clientMessageId` in React state for the draft message:
  - If the network fails or server doesn't confirm, the message is marked failed and a **Retry send** button appears.
  - Retrying sends the **same** `clientMessageId` — if the server actually already stored the first attempt, it replies `replayed: true` (HTTP 200) without creating a duplicate.
  - Only after a confirmed 2xx is the draft cleared and a fresh `clientMessageId` generated for the next message.
- `Header` polls `/conversations` every 30s for logged-in users to show the unread badge on `Inbox`; opening a conversation marks messages read and updates the badge.

---

## 4. UI & UX Conventions Preserved

These behaviors were explicitly chosen and are protected — do not regress them when editing styles or components:

1. **Automatic hero background slideshow (`Welcome.jsx` + `src/heroSlides.js`)**
   - Uses **only the 5 real user Goma photos** in `public/hero/`.
   - Crossfades automatically every **4.5 seconds** (`4500 ms` timer) — **no arrows, no dots, no hover-pause controls**.
   - Implemented as layered slide `<div>`s with inline `style={{ backgroundImage: ... }}` (`opacity` transition controlled by active slide class `.hero-slide-active`).
   - Respects `prefers-reduced-motion: reduce`: `Welcome.jsx` checks `matchMedia("(prefers-reduced-motion: reduce)")` (and listens for changes) and **stops the auto-advance interval entirely** for users who prefer reduced motion.
   - Because slides use inline `style={{ backgroundImage }}`, Nginx CSP explicitly includes `style-src 'self' 'unsafe-inline'` (styles only — `script-src 'self'` stays strict with **no** inline scripts).
2. **Full-width layout on large screens**
   - `.container` is `width: 100%; max-width: none; margin: 0 auto; padding: 0 16px;` — pages span the full viewport width edge-to-edge (forms intentionally use `.container.narrow` at `680px` for readability). At 1920px the hero measures `left: 0, width: 1920px`.
3. **Single-line mobile navbar**
   - `.header-row` and `.main-nav` use `flex-wrap: nowrap` with compact mobile font/gap rules (`styles.css` media queries for ≤640px and narrow screens).
   - Logged-out: **`K Kwetu Solution   Home   Listings   Log in   Sign up`** on one line.
   - Logged-in: **`K Kwetu Solution   Home   Listings   Inbox   Menu`** on one line (`My listings`, user name, `Admin` link, and `Log out` are `.nav-desktop-only` on small screens and accessible inside the `Menu` dropdown — `#mobile-nav-menu` with `aria-expanded` / `aria-controls`).
   - Verified on real Chromium viewports at **1920, 390, 360, and 320 px**: single row, no brand overlap, and `document.documentElement.scrollWidth === window.innerWidth` (zero horizontal overflow). Test at 360 px minimum per NFR-01 (we support down to 320 px too).
4. **Password field UX (`src/password.jsx`)**
   - **Show / Hide toggle**: `<button type="button" className="password-toggle">` inside `.password-field` flex row (`flex: 1` input + fixed-width button so long passwords never overflow the row).
     - Flips `input.type` between `password` and `text` **without clearing or changing** the typed value.
     - Keeps keyboard focus on the input when clicked with a mouse via `onMouseDown={(e) => e.preventDefault()}`.
     - Full screen-reader support: `aria-label` (`"Show password"` / `"Hide password"`), `aria-pressed`, `aria-controls` pointing at the input `id`.
   - **Capital-letter & length requirement handling on Register**:
     - Live checklist `PasswordRequirements` updates on every keystroke: *"Between 8 and 128 characters"* and *"At least one capital letter (A–Z)"* (`.req-met` green `✓` vs `.req-unmet` `○`, plus `.sr-only` text for screen readers).
     - HTML constraint attributes on Register only: `minLength={8}`, `maxLength={128}`, `pattern="(?=.*[A-Z]).{8,128}"` with descriptive `title` tooltip, `autoComplete="new-password"`.
     - Extra JS check in `handleSubmit` displays a clear banner message if policy fails before sending a network request.
     - Backend still validates identically (`backend/src/utils/password.js`) — client checks are UX, not the security boundary.
   - **Login compatibility**: Login's `PasswordField` has **no `pattern` attribute** and `autoComplete="current-password"`, so existing accounts created before the capital rule can still log in.
   - **Caps Lock warning**: `onKeyDown` / `onKeyUp` / `onChange` inspect `event.getModifierState("CapsLock")` and show `Caps Lock is on — check your uppercase letters.` (`role="status"`), cleared on blur.

---

## 5. Routes Map

| Route | Component | Access | Purpose |
|---|---|---|---|
| `/` | `Welcome` | Public | Hero slideshow, headline, CTA, Why Kwetu (FR-36) |
| `/listings` | `Listings` | Public | Browse & filter published listings (FR-14/15/18) |
| `/listings/:id` | `ListingDetail` | Public (contact requires login) | Listing details + Contact owner (FR-19, BR-11) |
| `/login` | `Login` | Public | Log in (FR-02) |
| `/register` | `Register` | Public | Create account — gets `seeker` + `owner` (FR-01, A-04) |
| `/my-listings` | `OwnerListings` (`Protected`) | Logged in (`owner` role) | Owner dashboard, availability toggle, edit, archive (FR-11/13) |
| `/my-listings/new` | `ListingForm` (`Protected`) | Logged in | Publish a new listing with photos (FR-07/08/09) |
| `/my-listings/:id/edit` | `ListingForm` (`Protected`) | Owner / Admin | Edit an existing listing (FR-10) |
| `/inbox` | `Inbox` (`Protected`) | Logged in | Conversation list with unread indicators (FR-27) |
| `/inbox/:id` | `ConversationThread` (`Protected`) | Participants only | Read & send messages, reliable retry resend (FR-26, NFR-09) |
| `/admin` | `Admin` (`Protected adminOnly`) | Admin | Moderate listings & accounts with reasons (FR-33/34) |
| `*` | `Navigate to="/"` | — | Unknown paths redirect home (server 404s only for true API/static misses) |

---

## 6. Environment Variables & Proxy Configuration

**Template file:** copy **[`frontend/.env.example`](.env.example)** to `frontend/.env` for local Vite dev/custom builds. All committed templates are whitelisted in `.gitignore` (`.env` itself is never committed). No API URL, domain, or database credential is hardcoded in application source.

There are **three distinct configuration layers** — keeping them separate is why the exact same Docker image runs both in local Docker Compose and on Render:

### A. Browser API base URL — `src/api.js` (build-time, optional `VITE_API_URL`)

| Variable | Default | When to set |
|---|---|---|
| `VITE_API_URL` | `""` (empty → relative `/api`) | **Leave empty in almost all cases** (Docker Compose and Render). Browser then calls `/api/...` on its own origin (satisfies CSP `connect-src 'self'` and avoids CORS preflights). If set, `src/api.js` normalizes it to end in `/api` (e.g. `https://api.example.com` → `https://api.example.com/api`). Can be passed as Docker `--build-arg VITE_API_URL=...` (baked into the JS bundle at build time — changing it later requires a rebuild). Never hardcode `localhost` here for production. |

`api(path, options)` builds `${API_BASE}${path}` — there is no `http://localhost:5000` fallback in `src/api.js`.

### B. Vite dev / preview server (`vite.config.js` — never shipped in the Docker runtime image)

`vite.config.js` merges `loadEnv` from the **repository root** and **`frontend/`** (`frontend/.env` values take precedence over root `.env` for the same key):

| Variable | Default | Effect (Vite dev/preview only) |
|---|---|---|
| `BACKEND_URL` | unset → `http://127.0.0.1:${PORT \|\| 5000}` | Server-side dev proxy target for `/api` and `/uploads` (e.g. `http://127.0.0.1:5005` to hit the Compose backend published on `BACKEND_PORT=5005`). Only used by Vite's Node dev/preview server, never bundled into browser JS. |
| `PORT` | `5000` (fallback only) | Fallback backend port for the Vite dev proxy when `BACKEND_URL` is unset. |
| `VITE_PORT` | `5173` | Port for Vite's dev server (`npm run dev`, `host: true` for LAN phones). |
| `VITE_PREVIEW_PORT` | `4173` | Port for Vite's preview server (`npm run preview`). |

Because Vite's dev server binds `host: true`, if you open the dev app on your phone via `http://<LAN-IP>:5173`, API requests still go to the same origin `:5173` and Vite proxies them server-side to `BACKEND_URL` — no CORS issues and no hardcoded IP inside the bundle.

### C. Production Nginx container — runtime env vars (read every time the container starts)

Rendered from `nginx.conf` into `/etc/nginx/conf.d/default.conf` by `/docker-entrypoint.d/40-kwetu-proxy.sh` via `envsubst` **with an explicit 4-variable allowlist** (so Nginx's own `$uri`, `$remote_addr`, etc. are never touched):

| Variable | Default (in Dockerfile / script) | Effect at container startup |
|---|---|---|
| `BACKEND_INTERNAL_URL` | `http://backend:5000` (Compose default; also overridable via `BACKEND_INTERNAL_URL` in root `.env` or Compose environment) | Backend origin that Nginx proxies `/api/` and `/uploads/` to. **On Render set this to `https://<your-backend-service>.onrender.com`** — takes effect on container restart in milliseconds, **no image rebuild**. Validated to start with `http://` or `https://` (container exits with a clear error otherwise). |
| `PORT` | `80` in image (`PORT: 80` in Compose) | Port Nginx listens on (`listen ${PORT};`). **On Render do not set it** — Render injects `PORT` automatically and Nginx listens on it. Validated to be numeric. |
| `NGINX_RESOLVER` / `BACKEND_PROXY_HOST` | Derived automatically inside `40-kwetu-proxy.sh` | `BACKEND_PROXY_HOST` = upstream hostname (used for upstream `Host` header, TLS SNI `proxy_ssl_name`, and `proxy_ssl_server_name on` so Render's `*.onrender.com` HTTPS router routes correctly). `NGINX_RESOLVER` = first `nameserver` from `/etc/resolv.conf` so upstream hostnames are resolved at request time (`resolver ... valid=15s ipv6=off;`) and container IP changes don't break proxying. |

---

## 7. Running the Frontend

### Option A — Docker Compose (recommended; matches production Nginx serving)

From the repository root (works with **no `.env` file** on a fresh clone):

```bash
docker compose up --build
```

- Opens on **`http://localhost:6080`** (override with `FRONTEND_PORT` host env or `.env`, e.g. `FRONTEND_PORT=7080 docker compose up --build` — only the published host port changes; Nginx still proxies to `http://backend:5000` internally).
- Rebuild after frontend source changes: `docker compose up -d --build frontend`.

### Option B — Local Vite development on your machine

Prerequisite: **Node.js ≥ 22** (`node -v`) and npm. Also have the API reachable (either host `npm run dev` on port `5000` or Docker backend on its `BACKEND_PORT`).

```bash
cd frontend
npm ci
npm run dev        # Vite dev server with HMR at http://localhost:5173 (proxies /api & /uploads)
```

To target a specific running API from Vite dev (PowerShell example):

```powershell
$env:BACKEND_URL = "http://127.0.0.1:5005"
npm run dev
```

### Production build & local preview

```bash
cd frontend
npm ci
npm run build      # outputs production bundle to frontend/dist/ (hashed assets, minified)
npm run preview    # serves dist/ locally at http://localhost:4173 (with /api & /uploads proxy)
```

### npm scripts

| Script | Command | Description |
|---|---|---|
| `npm run dev` | `vite` | Start Vite dev server with hot module replacement and API proxy |
| `npm run build` | `vite build` | Build optimized production static files into `dist/` |
| `npm run preview` | `vite preview` | Serve `dist/` locally to check a production build before deploying |

---

## 8. Docker Build & Nginx Configuration Details

`frontend/Dockerfile` is a **two-stage build**:

1. **Stage 1 (`node:22-alpine AS build`)**:
   - Copies `package*.json` first and runs `npm ci` (deterministic install from lockfile; `frontend/.dockerignore` excludes local `node_modules`, `dist`, `.env*` so Windows `node_modules` or local `.env` secrets never enter the image).
   - Sets `ARG VITE_API_URL=""` + `ENV VITE_API_URL=$VITE_API_URL` (empty by default → relative `/api` in the bundle), copies source and runs `npm run build` → `/app/dist`.
2. **Stage 2 (`nginx:stable-alpine`)**:
   - Copies `nginx.conf` to **`/etc/nginx/kwetu.conf.template`** (intentionally **outside** `/etc/nginx/templates/` so the official `20-envsubst-on-templates.sh` cannot mangle it) and `docker-entrypoint.d/40-kwetu-proxy.sh` (executable) to **`/docker-entrypoint.d/40-kwetu-proxy.sh`**.
   - At container start, the official Nginx entrypoint runs `40-kwetu-proxy.sh`, which validates `PORT` and `BACKEND_INTERNAL_URL`, derives `BACKEND_PROXY_HOST` and `NGINX_RESOLVER`, and writes `/etc/nginx/conf.d/default.conf`.
   - Copies only `/app/dist` to `/usr/share/nginx/html` (build tools, `node_modules`, and source code are not shipped in the final runtime image).
   - `ENV PORT=80` and `ENV BACKEND_INTERNAL_URL=http://backend:5000` defaults; Compose maps `${FRONTEND_PORT:-6080}:80` and healthchecks via `wget`. The CI workflow publishes this image to **`ghcr.io/alcode03/kwetu-frontend`** on merge to `main` (tags `latest`, `main`, `1.0.<run_number>`, `sha-<short>` plus an automatic GitHub Release `v1.0.<run_number>`; `v*` tag pushes publish `vX.Y.Z`/`X.Y.Z`/`X.Y` semver tags and a release for that tag).

Key `nginx.conf` behaviors:

| Area | Setting & why |
|---|---|
| Listen port & upstream | `listen ${PORT};` (env-driven); `resolver ${NGINX_RESOLVER} valid=15s ipv6=off;` + variable `proxy_pass` for runtime upstream resolution |
| Server identity | `server_tokens off;` (hides Nginx version), `client_max_body_size 32m;` (room for 6 photos even if uncompressed; Express enforces 5 MB per photo and client compresses first) |
| Compression | `gzip on` for text/css/js/json/svg (≈3× smaller JS payload over mobile networks, NFR-02) |
| SPA routing | `location / { try_files $uri $uri/ /index.html; }` — page refresh on `/listings/13` or `/inbox/4` works instead of Nginx 404 |
| API proxy | `location /api/` → `proxy_pass $kwetu_backend;` (variable holding `${BACKEND_INTERNAL_URL}` with no URI suffix, so the original `/api/...` request URI is forwarded verbatim), `proxy_set_header Host "${BACKEND_PROXY_HOST}"`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto` headers, **`proxy_ssl_server_name on` + `proxy_ssl_name` for HTTPS upstreams (Render)**, `proxy_connect_timeout 10s`, `proxy_read_timeout 60s` |
| Uploads proxy | `location /uploads/` → `proxy_pass $kwetu_uploads;` (`${BACKEND_INTERNAL_URL}` upstream, same headers + SNI) with `Cache-Control: public, immutable` and 7-day expiry (upload filenames are immutable UUIDs) |
| Static caching | `/assets/` (Vite content-hashed filenames) cached `1y, public, immutable`; `/hero/` images cached 7 days and return real `404` if a file is missing (`try_files $uri =404`, never HTML); `/index.html` sent with `Cache-Control: no-cache` so new deployments take effect immediately |
| SPA security headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, restrictive `Permissions-Policy`, and `Content-Security-Policy`: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'` |
| Header inheritance note | Nginx `add_header` directives do not merge from `server` into a `location` block that defines its own `add_header`. `location /api/` defines `add_header X-Content-Type-Options` intentionally so Express's single strict API CSP is returned without a duplicate SPA CSP header. |

> **HTTPS note (NFR-04):** locally and in Compose the container Nginx listens on `PORT` (80) for HTTP. **On Render, Render's load balancer terminates HTTPS automatically on your free `https://<service>.onrender.com` URL and redirects HTTP → HTTPS** — Nginx inside the container simply listens on Render's injected `PORT` and proxies to the backend's `https://...onrender.com` URL over TLS with SNI. On a VPS, put Caddy/host Nginx/Traefik in front for TLS. Because the SPA uses relative `/api` URLs and `BACKEND_INTERNAL_URL` is a runtime env var, **no frontend rebuild is needed when switching domains or moving from Compose to Render.**

---

## 9. Accessibility, Compatibility & State Handling

- **Accessibility (NFR-13):** semantic landmarks (`header`, `nav` with `aria-label`, `main`, `footer`), real `<label htmlFor>` on password & photo inputs and wrapping `<label>` on other form controls, `alt` text on listing and hero photos, keyboard-focusable buttons/links with visible focus styles (`:focus-visible`), `aria-expanded`/`aria-controls` on the mobile Menu button, `aria-pressed`/`aria-label` on Show/Hide, `role="status"` on Caps Lock and compression status messages, and an `.sr-only` visually-hidden utility for screen-reader-only text.
- **Usability & failure states (NFR-01, NFR-03):** mobile-first single-column grids that expand to multi-column layouts on wider screens; form inputs `width: 100%` with `box-sizing: border-box` (no 360 px overflow); every fetch failure surfaces `ErrorBanner` with a **Retry** action (`setReload(n => n + 1)` re-runs the page's `useCallback` loader) and inline spinners (`<Spinner />`) instead of blank screens.
- **Browser support (NFR-11):** targets current Chrome, Edge, Firefox, and Safari on Android, iOS, and desktop. Uses standard modern browser APIs (`fetch`, `FormData`, `URL.createObjectURL`, `crypto.randomUUID` with fallback, `<canvas>`). `imageCompression.js` includes fallbacks when `createImageBitmap` options or canvas encoding differ across Safari/iOS versions.

---

## 10. Security Notes for Frontend Developers

- **Never store secrets or admin credentials in frontend code or `.env` variables bundled by Vite.** Anything prefixed with `VITE_` is embedded in public JS. We intentionally need none.
- **Session token storage:** tokens live in `localStorage` (`kwetu_session_token`) to support `Authorization: Bearer` headers (immune to classic cookie CSRF). Because tokens are readable by JS, XSS prevention is critical — do not introduce `dangerouslySetInnerHTML`, `eval`, or inline `<script>` injections, and keep the strict `script-src 'self'` CSP header intact.
- **Never rely on hidden buttons for security:** `Admin` routes and owner-only controls are hidden in the UI for convenience, but the backend enforces role and ownership on every endpoint (NFR-05).
- **Keep `X-Frame-Options: DENY` and `frame-ancestors 'none'` enabled** in `nginx.conf`. (Note: these headers intentionally block embedding Kwetu pages inside `<iframe>`s, including same-origin test iframes — use browser DevTools device emulation or real viewport sizing to test responsive layouts.)

---

## 11. MVP Scope Notes (Frontend)

The UI covers the Project Definition **MVP** screens and flows: welcome + footer (**FR-36, FR-37**), login/register/logout (**FR-01–03**), browse/filter/details (**FR-14/15/18/19**), owner publish/edit/availability/dashboard (**FR-07–11, FR-13**; `DELETE` archives via API, full Phase 2 open-conversation warning modal **FR-12** not built), inbox & messaging with unread badges and reliable resend (**FR-24–27, FR-30, NFR-09**), and admin unpublish/suspend with reasons (**FR-33, FR-34**, plus owner reading moderation context via API).

Phase 2 / Phase 3 screens deliberately **not** present yet: account recovery (**FR-04**), profile edit (**FR-05**), price sort & text search (**FR-16/17**), favorites (**FR-21–23**), close conversation (**FR-29**), user reporting (**FR-31/32**), pre-approval review queue (**FR-35**, since MVP D-03 publishes immediately), stay-cost calculator (**FR-20**), and testimonials (**FR-38**). Self-service account deletion (part of **NFR-06**) and a centralized translation dictionary (for **NFR-12** French localization under D-02) are also pending future work — tracked honestly in the root `README.md` and `backend/README.md`.
