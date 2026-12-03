# EventHive API

EventHive is an Express 5 and PostgreSQL backend for event management and seat-count ticket booking.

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

## Events

- `POST /api/v1/events` creates an event for the authenticated organizer. Send JSON with `title`, `description`, `category`, `date`, `location`, `total_seats`, and `price`.
- `GET /api/v1/events` lists events newest first. Use `?search=TypeScript` to match the title or description.
- `GET /api/v1/events/:id` returns the event and its organizer details.
- `PATCH /api/v1/events/:id` lets the owner update any of the create fields. Capacity changes account for confirmed tickets.
- `DELETE /api/v1/events/:id` lets the owner delete an event with no confirmed bookings.

Run `npm run test:events` with PostgreSQL configured. The tests roll back their schema and data after checking the API.

## Bookings

- `POST /api/v1/bookings` reserves seats for the authenticated user. Send JSON with `event_id` and `tickets_booked`. The API calculates the total price and returns the confirmed booking.
- `GET /api/v1/bookings` lists the authenticated user's bookings newest first, including cancelled bookings and nested event details.
- `PATCH /api/v1/bookings/:id/cancel` cancels the authenticated user's booking for an upcoming event and restores its seats. An already cancelled booking returns `409`.

Run `npm run test:bookings` with PostgreSQL configured. It uses a temporary test schema to verify the API and concurrent seat changes.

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
