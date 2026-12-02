# EventHive API

EventHive is an Express 5 and PostgreSQL backend for event management and seat-count ticket booking. This repository currently contains Phase 1 (project initialization) and Phase 2 (database setup) of the assignment.

## Requirements

- Node.js 22.x or 24.x
- npm
- A PostgreSQL database hosted on NeonDB, Supabase, or Aiven

The project uses TypeScript strict mode, the native `pg` Pool driver, and raw parameterized SQL. It does not use an ORM.

## Setup on Windows

```powershell
npm install
Copy-Item .env.example .env
```

Set the environment values in `.env`. For NeonDB, copy the pooled PostgreSQL connection string from the Neon dashboard into `DATABASE_URL` and retain the SSL settings in the URL.

Start the development server to connect to PostgreSQL and initialize the schema.

```powershell
npm run dev
```

The server starts listening after database initialization succeeds. Use `npm run type-check` and `npm run build` to verify the TypeScript project.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Secret used to sign and verify JWTs |
| `JWT_EXPIRES_IN` | Access token lifetime, for example `7d` |
| `PORT` | HTTP server port, for example `5000` |

Never commit `.env`. The tracked `.env.example` contains placeholders only.

## Authentication

- Send JSON to `POST /api/v1/auth/signup` with `name`, `email`, `password`, and optional `role`.
- Send JSON to `POST /api/v1/auth/login` with `email` and `password`. Send the JWT from `data.token` as `Authorization: Bearer <token>` or `Authorization: <token>` on protected requests.

Run `npm run test:auth` to check the authentication HTTP contract.

## Project structure

```text
src/
├── app.ts
├── server.ts
└── config/
    ├── db.ts
    ├── index.ts
    └── schema.ts
```

Each feature module will follow `route → controller → service → repository`.

## Database design

The schema creates the three required application tables (`users`, `events`, and `bookings`) with keys, validation constraints, automatic timestamps, and indexes. PostgreSQL blocks event deletion when confirmed bookings exist. Deleting an eligible event also removes its cancelled bookings.
