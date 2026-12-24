# Kwetu Solution

The React + Vite frontend, backend API, PostgreSQL databases and pgAdmin all run together with Docker Compose.

## Quick start

From the repository root:

```sh
cp .env.example .env   # optional; Compose provides defaults
docker compose up --build
```

- Frontend: http://localhost:6080 (`FRONTEND_PORT` in `.env`)
- API: http://localhost:5000/api/health
- Database health: http://localhost:5000/api/health/db
- pgAdmin: `PGADMIN_PORT` from `.env` (default `5050`)

The backend container waits for the development database, applies pending migrations, then starts the API. See `backend/README.md` for more details.

To load the 7 sample Goma apartments and their photos:

```sh
docker compose exec backend npm run seed
```

Or set `RUN_SEED=true` in `.env` to load them automatically on startup. The seed is idempotent; re-running it updates the existing rows instead of creating duplicates.

## Frontend

`frontend/` is a mobile-first React + Vite SPA built into Nginx, which serves the static assets and proxies `/api` and `/uploads` to the backend container. For local development with hot reload:

```sh
cd frontend
npm install
npm run dev   # http://localhost:5173 (proxies /api and /uploads to localhost:5000)
```

The UI covers the MVP: welcome page and footer, browsable/filterable listing cards and details, owner listing forms and availability controls, conversation inbox with idempotent message retries, and admin listing/account moderation with recorded reasons.
