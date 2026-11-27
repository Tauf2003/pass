# Paas — nearby restaurant deals

Paas is a full-stack MVP for finding local restaurant offers, claiming a one-use code, and redeeming that code at the counter. The frontend and backend are separate: the web app calls a JSON REST API, and a future iOS or Android app can call the same API with the same account and claim data.

## Run it locally

You need Node.js 20 or newer. From this folder:

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Open `http://localhost:5173`. Vite serves the React website and sends `/api` requests to the Express API at `http://localhost:3000`. The first API start creates `server/data/paas.sqlite` and seeds four sample Indore deals. Remove that local database file to reset the sample data.

## What works

- Customer accounts with hashed passwords and expiring bearer-token sessions
- City-based deal discovery, category filters, optional nearby search using browser location, and locally saved offers
- Database-backed claims with unique promo codes, one claim per customer per deal, availability limits, and expiry
- Customer code history
- Restaurant accounts with a restaurant desk to publish and pause deals
- Restaurant code verification and one-time redemption
- A documented REST API under `/api` for both the website and future mobile clients

The original local illustrations are in `public/assets`. Deal cards and restaurant details are editable in the database; the four seed offers are examples for Indore.

## Production build

```powershell
npm run build
npm start
```

Before deployment, set a private `JWT_SECRET` with at least 32 random characters, a persistent `SQLITE_PATH`, and `ALLOWED_ORIGINS` to the website and app origins. Email verification, password reset, maps/geocoding, payment collection, abuse monitoring, and production database backups are not wired yet. SQLite is useful for local development and a small pilot on one server; move the database to PostgreSQL before running multiple API instances or a larger public launch. The REST contract can stay the same during that database move.

## Project layout

- `src/` — React website and API client
- `server/` — Express API, authentication, schema, and sample data
- `public/assets/` — local illustration assets
- `vite.config.js` — development API proxy
- `server/data/` — generated local database (ignored by Git)
