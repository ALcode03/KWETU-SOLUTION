# Kwetu Solution

The backend API, PostgreSQL databases and pgAdmin all run together with Docker Compose.

## Quick start

From the repository root:

```sh
cp .env.example .env   # optional; Compose provides defaults
docker compose up --build
```

- API: http://localhost:5000/api/health
- Database health: http://localhost:5000/api/health/db
- pgAdmin: `PGADMIN_PORT` from `.env` (default `5050`)

The backend container waits for the development database, applies pending migrations, then starts the API. See `backend/README.md` for more details.
