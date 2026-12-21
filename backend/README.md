# Kwetu Solution - Backend

Express API for Kwetu Solution, a rental platform for Goma.

## Requirements
- Node.js 20 or later
- PostgreSQL 16 (a local install or Docker)

## Setup
1. `cd backend`
2. `npm install`
3. `cp .env.example .env`, then replace `your_password` in `DATABASE_URL` with your database password.
4. `npm run dev`

## Check that it works
Open http://localhost:5000/api/health. You should see `{"status":"ok","service":"kwetu-backend"}`.

## Scripts
- `npm run dev`: starts the server and restarts it on file changes.
- `npm start`: starts the server once.

## Structure
- `src/server.js`: Express app and routes.
- `src/config.js`: reads and checks the environment variables.