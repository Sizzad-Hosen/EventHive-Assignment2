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

Open `.env` and set the four required values. For NeonDB, copy the pooled PostgreSQL connection string from the Neon dashboard into `DATABASE_URL`; keep `sslmode=require` in the URL.

Test the connection and create the schema:

```powershell
npm run db:test
npm run db:migrate
npm run check
```

`db:migrate` is safe to run again: table and index creation are guarded, and timestamp triggers are recreated consistently.

`npm run check` performs strict TypeScript checking, runs the Phase 1/2 structural tests, and compiles the project.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Secret used to sign and verify JWTs |
| `JWT_EXPIRES_IN` | Token lifetime, for example `7d` |
| `PORT` | HTTP server port, for example `5000` |

Never commit `.env`. The tracked `.env.example` contains placeholders only.

## Project structure

```text
src/
├── config/
│   ├── db.ts
│   └── env.ts
├── database/
│   ├── migrate.ts
│   ├── schema.sql
│   └── test-connection.ts
├── middleware/
├── modules/
│   ├── auth/
│   ├── booking/
│   └── event/
├── types/
└── utils/
```

Each feature module will follow `route → controller → service → repository`. The Express application, server, middleware, and feature implementations belong to the next assignment phases.

## Database design

The schema creates exactly the three required application tables: `users`, `events`, and `bookings`. It includes required primary keys, foreign keys, unique and check constraints, automatic timestamps, event-to-booking cascade deletion, and indexes for ownership, booking history, event ordering, and confirmed-booking lookups.
