# EventHive API

> **Event Management & Seat-Count Ticket Booking REST API**
>
> A modular, production-ready backend built with **Express 5**, **TypeScript (strict mode)**, and **PostgreSQL (`pg` Pool)** featuring raw parameterized SQL, transactional row-level seat locking, Zod request validation, and JWT role-based access control.

---

## Project Links

| Resource | URL |
| :--- | :--- |
| **GitHub Repository** | https://github.com/Sizzad-Hosen/EventHive-Assignment2 |
| **Live Deployment** | *Pending deployment — update with your Render, Railway, or Vercel base URL* |
| **Technical Interview Video** | *Pending upload — add public Google Drive or Unlisted YouTube link* |

---

## Key Features

- **Role-Based Authentication & Authorization:** Stateless `HS256` JWT authentication with `bcrypt` password hashing (10 salt rounds) and `attendee` / `organizer` role enforcement.
- **Transactional Seat Inventory:** Uses `BEGIN` / `COMMIT` / `ROLLBACK` transactions and `SELECT ... FOR UPDATE` row locks so concurrent ticket bookings, cancellations, and capacity updates never oversell seats or deadlock.
- **Raw Parameterized SQL (No ORM):** Every PostgreSQL query uses `$1, $2, ...` bindings via `pg.Pool` to prevent SQL injection.
- **Database-Enforced Integrity:** Automatic startup schema initialization (`initDB`) protected by a PostgreSQL advisory lock, complete with `CHECK` constraints, `UNIQUE` indexes, `ON DELETE` rules, `updated_at` triggers, and a deletion-guard trigger for events with confirmed bookings.
- **Strict Input Validation & Uniform Errors:** Zod validation middleware on `body`, `params`, and `query` paired with centralized error handling (`AppError` + `errorMiddleware`) that hides stack traces and raw SQL details from clients.

---

## Technology Stack & Architectural Rules

| Layer / Technology | Implementation |
| :--- | :--- |
| **Runtime** | Node.js (`22.x` or `24.x` LTS, ES Modules) |
| **Language** | TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`) |
| **Web Framework** | Express `5.x` (`^5.3.0`) with `cors` |
| **Architecture** | Feature-based modular layered architecture (`route` -> `controller` -> `service` -> `repository`) |
| **Database Driver** | PostgreSQL via native `pg` (`Pool`) — no ORM |
| **SQL Strategy** | Raw parameterized SQL (`$1, $2, ...`) + explicit row-level transaction locks |
| **Authentication** | `jsonwebtoken` (`HS256`) + `bcrypt` (salt rounds: `10`) |
| **Validation** | `zod` (`^4.6.7`) via `validateRequest` / `validateBody` middleware |
| **Error Handling** | Centralized 4-argument `errorMiddleware` + custom `AppError` class |

---

## Project Structure

```text
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
├── README.md
├── tsconfig.json
└── src/
    ├── app.ts                          # Express app setup, CORS, body parsers, route mounting, 404 & error handler
    ├── server.ts                       # Startup entry point: initializes DB schema, then starts HTTP server
    ├── config/
    │   ├── db.ts                       # pg.Pool instance, withTransaction helper, initDB runner
    │   ├── index.ts                    # Environment configuration loader (dotenv)
    │   └── schema.ts                   # Idempotent DDL, constraints, indexes, and PL/pgSQL triggers
    ├── middleware/
    │   ├── auth.middleware.ts          # JWT verification (Bearer or raw token) & authorizeRoles guard
    │   └── error.middleware.ts         # Centralized JSON error formatting & malformed JSON handling
    ├── modules/
    │   ├── auth/
    │   │   ├── auth.controller.ts      # HTTP handlers for signup and login
    │   │   ├── auth.repository.ts      # Parameterized SQL queries for users
    │   │   ├── auth.route.ts           # /api/v1/auth routes
    │   │   ├── auth.service.ts         # Password hashing, credential check, JWT issuance
    │   │   ├── auth.types.ts           # User role constants, type guards, and DTO types
    │   │   └── auth.validation.ts      # Zod schemas for signup and login
    │   ├── event/
    │   │   ├── event.controller.ts     # HTTP handlers for event CRUD
    │   │   ├── event.repository.ts     # Parameterized SQL queries, ILIKE search escaping, row locks
    │   │   ├── event.route.ts          # /api/v1/events routes
    │   │   ├── event.service.ts        # Ownership checks, seat recalculation, delete guards
    │   │   ├── event.types.ts          # EventRow and EventDetails types
    │   │   └── event.validation.ts     # Zod schemas for body, :id param, and search query
    │   └── booking/
    │       ├── booking.controller.ts   # HTTP handlers for create, list, and cancel
    │       ├── booking.repository.ts   # Transactional booking queries and nested event mapping
    │       ├── booking.route.ts        # /api/v1/bookings routes
    │       ├── booking.service.ts      # Booking rules, seat decrement/restore, ordered row locking
    │       ├── booking.types.ts        # BookingRow and BookingHistoryItem types
    │       └── booking.validation.ts   # Zod schemas for booking payload and :id param
    ├── types/
    │   └── express.d.ts                # Express.Request augmentation adding req.user
    └── utils/
        ├── appError.ts                 # Custom operational error class with statusCode & field errors
        ├── createToken.ts              # HS256 JWT generator
        ├── sendResponse.ts             # Uniform JSON response envelope helper
        └── validate.ts                 # Generic Zod middleware for body, params, and query
```

### Request Lifecycle

```text
Request
  -> Express JSON / URL-encoded / Text Parsers + CORS
  -> Route (auth & authorizeRoles middleware + Zod validateRequest/validateBody)
  -> Controller (extracts validated input & req.user, formats response via sendResponse)
  -> Service (business rules, ownership checks, withTransaction boundaries)
  -> Repository (parameterized SQL queries on pg.Pool / PoolClient)
  -> Centralized errorMiddleware (maps AppError, syntax errors, and unexpected failures)
```

---

## User Roles & Permissions

| Role | Allowed Actions |
| :--- | :--- |
| **`attendee`** *(default)* | - Register and log in<br>- Browse and search all events (`GET /api/v1/events`, `GET /api/v1/events/:id`)<br>- Book tickets (`POST /api/v1/bookings`) with automatic seat validation and price calculation<br>- View own booking history (`GET /api/v1/bookings`) and cancel upcoming own bookings (`PATCH /api/v1/bookings/:id/cancel`) |
| **`organizer`** | - Create new events (`POST /api/v1/events`)<br>- Update (`PATCH /api/v1/events/:id`) and delete (`DELETE /api/v1/events/:id`) events they own<br>- All `attendee` permissions, **except** booking tickets for their own organized events (`403 Forbidden`) |

---

## Database Schema Design

The schema in [schema.ts](src/config/schema.ts) is executed automatically inside a transaction on server startup (`initDB()`), serialized with `pg_advisory_xact_lock(1884447664, 1)` so concurrent instances do not race during DDL setup.

### Table 1: `users`

| Column | Type & Constraints | Description |
| :--- | :--- | :--- |
| `id` | `INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Unique user identifier |
| `name` | `TEXT NOT NULL` | Display name |
| `email` | `TEXT NOT NULL UNIQUE` | Unique login email |
| `password` | `TEXT NOT NULL` | Bcrypt password hash (never returned in API responses) |
| `role` | `TEXT NOT NULL DEFAULT 'attendee'`, `CHECK (role IN ('attendee', 'organizer'))` | Access control role |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last update timestamp (auto-refreshed via trigger) |

### Table 2: `events`

| Column | Type & Constraints | Description |
| :--- | :--- | :--- |
| `id` | `INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Unique event identifier |
| `title` | `TEXT NOT NULL` | Event title |
| `description` | `TEXT NOT NULL` | Detailed event description |
| `category` | `TEXT NOT NULL` | Event category (e.g., `tech`, `music`, `workshop`) |
| `date` | `TIMESTAMPTZ NOT NULL` | Scheduled event timestamp (UTC) |
| `location` | `TEXT NOT NULL` | Physical venue or online meeting link |
| `total_seats` | `INTEGER NOT NULL`, `CHECK (total_seats > 0)` | Maximum ticket capacity |
| `available_seats` | `INTEGER NOT NULL`, `CHECK (available_seats BETWEEN 0 AND total_seats)` | Remaining seats (initialized equal to `total_seats`) |
| `price` | `NUMERIC(12, 2) NOT NULL`, `CHECK (price >= 0 AND price <> 'NaN'::NUMERIC)` | Price per single ticket (returned by `pg` as a 2-decimal string) |
| `organizer_id` | `INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT` | Creator user ID |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last update timestamp (auto-refreshed via trigger) |

### Table 3: `bookings`

| Column | Type & Constraints | Description |
| :--- | :--- | :--- |
| `id` | `INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Unique booking identifier |
| `event_id` | `INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE` | Event ID (cancelled bookings cascade-delete when an eligible event is deleted) |
| `attendee_id` | `INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT` | Booking owner user ID |
| `tickets_booked` | `INTEGER NOT NULL`, `CHECK (tickets_booked > 0)` | Number of seats reserved |
| `total_price` | `NUMERIC(22, 2) NOT NULL`, `CHECK (total_price >= 0 AND total_price <> 'NaN'::NUMERIC)` | Stored snapshot `tickets_booked * events.price` |
| `status` | `TEXT NOT NULL DEFAULT 'confirmed'`, `CHECK (status IN ('confirmed', 'cancelled'))` | Booking status |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last update timestamp (auto-refreshed via trigger) |

### Indexes & Triggers

- **Indexes:**
  - `events_organizer_id_idx` on `events (organizer_id)`
  - `events_created_at_idx` on `events (created_at DESC)`
  - `bookings_event_status_idx` on `bookings (event_id, status)`
  - `bookings_attendee_created_at_idx` on `bookings (attendee_id, created_at DESC)`
- **Triggers:**
  - `users_touch_updated_at`, `events_touch_updated_at`, `bookings_touch_updated_at`: `BEFORE UPDATE` triggers calling `eventhive_touch_updated_at()` (`clock_timestamp()`) so `updated_at` always advances even within the same transaction.
  - `events_guard_deletion`: `BEFORE DELETE` trigger on `events` that raises PostgreSQL error code `23503` if any booking with `status = 'confirmed'` exists for the event.

---

## Authentication & Authorization Rules

- **JWT Signing & Verification:** Tokens are signed with `HS256` and payload `{ "id": <number>, "role": "<attendee|organizer>" }`. Verification enforces `algorithms: ["HS256"]` and validates that `id` is a positive safe integer and `role` is valid.
- **Authorization Header Formats:** Protected endpoints accept both:
  - `Authorization: Bearer <JWT_TOKEN>`
  - `Authorization: <JWT_TOKEN>`
- **Error Precedence on Protected `:id` Routes:**
  1. Path/body validation (`400 Bad Request`)
  2. Token verification (`401 Unauthorized`)
  3. Resource lookup (`404 Not Found`)
  4. Role or ownership verification (`403 Forbidden`)
- **Login Caching:** `POST /api/v1/auth/login` sets `Cache-Control: no-store` to prevent proxies or browsers from caching issued tokens.

---

## Getting Started

### 1. Prerequisites

- **Node.js** `22.x` or `24.x`
- **npm**
- A **PostgreSQL** database (e.g., NeonDB, Supabase, Aiven, or local PostgreSQL)

### 2. Installation & Environment Setup

Clone the repository, install dependencies, and create `.env` from `.env.example`:

```bash
git clone https://github.com/Sizzad-Hosen/EventHive-Assignment2.git
cd EventHive-Assignment2
npm install
```

Create your local `.env` file:

- **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env
  ```
- **macOS / Linux:**
  ```bash
  cp .env.example .env
  ```

#### Environment Variables

| Variable | Required | Example | Description |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | Yes | `postgresql://user:pass@host/db?sslmode=require` | PostgreSQL connection string. Keep SSL query parameters (such as `?sslmode=require`) when using hosted providers like NeonDB. |
| `JWT_SECRET` | Yes | `replace_with_a_long_random_secret` | Secret key used to sign and verify `HS256` JWT tokens. |
| `JWT_EXPIRES_IN` | No | `7d` | Access token lifetime passed to `jsonwebtoken` (defaults to `7d` if omitted). |
| `PORT` | Yes | `5000` | Port the Express HTTP server listens on. Must be explicitly set in `.env` or your host environment. |

> **Security Note:** Never commit `.env` to version control (`.env` and `.env.*` are ignored in `.gitignore`, while `.env.example` tracks placeholders only).

### 3. Running the Server

**Development mode (auto-reloads via `tsx watch`):**

```bash
npm run dev
```

**Type-checking and production build:**

```bash
npm run type-check
npm run build
npm start
```

On startup, `server.ts` runs `initDB()` first and only binds `app.listen(config.port)` after PostgreSQL connects and initializes the schema. If database initialization fails, the process logs the error, closes the pool, and exits with code `1`.

### 4. Available NPM Scripts

| Script | Command | Purpose |
| :--- | :--- | :--- |
| `npm run dev` | `tsx watch src/server.ts` | Start development server with file watching |
| `npm run type-check` | `tsc --noEmit` | Run strict TypeScript type-checking |
| `npm run build` | `tsc` | Compile TypeScript source from `src/` into `dist/` |
| `npm start` | `node dist/server.js` | Run compiled production server |

> **Note on `test:*` scripts:** `package.json` defines `test:auth`, `test:events`, and `test:bookings` pointing to `tests/*.test.mjs`, but the `tests/` directory is not included in this repository snapshot.

---

## API Endpoints Reference

Base prefix for all API routes: `/api/v1`

### Health / Root Check

#### `GET /`
- **Access:** Public
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "This is the EventHive API",
    "author": "Sizzad"
  }
  ```

---

### Authentication Module

#### 1. Register User
- **Endpoint:** `POST /api/v1/auth/signup`
- **Access:** Public
- **Validation Rules:**
  - `name`: required non-empty string (trimmed)
  - `email`: required valid email (trimmed)
  - `password`: required non-empty string, maximum 72 UTF-8 bytes
  - `role`: optional; accepts `"attendee"` or `"organizer"` (defaults to `"attendee"`)
- **Request Body:**
  ```json
  {
    "name": "Sarah Connor",
    "email": "sarah@eventhive.com",
    "password": "securePassword123",
    "role": "organizer"
  }
  ```
- **Success Response (`201 Created`):**
  ```json
  {
    "success": true,
    "message": "User registered successfully",
    "data": {
      "id": 1,
      "name": "Sarah Connor",
      "email": "sarah@eventhive.com",
      "role": "organizer",
      "created_at": "2026-11-15T09:00:00.000Z",
      "updated_at": "2026-11-15T09:00:00.000Z"
    }
  }
  ```
- **Error Cases:**
  - `400 Bad Request` — Validation failure
  - `409 Conflict` — Email already registered (`"Email already registered"`)

#### 2. User Login
- **Endpoint:** `POST /api/v1/auth/login`
- **Access:** Public
- **Response Header:** `Cache-Control: no-store`
- **Request Body:**
  ```json
  {
    "email": "sarah@eventhive.com",
    "password": "securePassword123"
  }
  ```
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Login successful",
    "data": {
      "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
      "user": {
        "id": 1,
        "name": "Sarah Connor",
        "email": "sarah@eventhive.com",
        "role": "organizer"
      }
    }
  }
  ```
- **Error Cases:**
  - `400 Bad Request` — Validation failure
  - `401 Unauthorized` — Invalid email or password (`"Invalid email or password"`)

---

### Events Module

#### 3. Create Event
- **Endpoint:** `POST /api/v1/events`
- **Access:** Protected (`organizer` role only)
- **Headers:** `Authorization: Bearer <JWT_TOKEN>` or `Authorization: <JWT_TOKEN>`
- **Validation & Business Rules:**
  - `title`, `description`, `category`, `location`: required non-empty trimmed strings (null bytes rejected)
  - `date`: required ISO 8601 datetime with timezone offset (e.g., `Z` or `+06:00`), year `1`–`9999`
  - `total_seats`: positive integer (`1` to `2,147,483,647`)
  - `price`: number `>= 0` and `<= 9,999,999,999.99`, in increments of `0.01`
  - `organizer_id` is taken strictly from `req.user.id` and `available_seats` is initialized equal to `total_seats`
- **Request Body:**
  ```json
  {
    "title": "TypeScript Advanced Architecture",
    "description": "Deep dive into enterprise TS patterns and modular design.",
    "category": "tech",
    "date": "2026-12-10T10:00:00.000Z",
    "location": "Dhaka Tech Hub",
    "total_seats": 50,
    "price": 1500.00
  }
  ```
- **Success Response (`201 Created`):**
  ```json
  {
    "success": true,
    "message": "Event created successfully",
    "data": {
      "id": 1,
      "title": "TypeScript Advanced Architecture",
      "description": "Deep dive into enterprise TS patterns and modular design.",
      "category": "tech",
      "date": "2026-12-10T10:00:00.000Z",
      "location": "Dhaka Tech Hub",
      "total_seats": 50,
      "available_seats": 50,
      "price": "1500.00",
      "organizer_id": 1,
      "created_at": "2026-11-15T10:30:00.000Z",
      "updated_at": "2026-11-15T10:30:00.000Z"
    }
  }
  ```
- **Error Cases:** `400` Validation failure · `401` Missing/invalid token · `403` Caller is not an `organizer`

#### 4. Get All Events (With Optional Search)
- **Endpoint:** `GET /api/v1/events` or `GET /api/v1/events?search=TypeScript`
- **Access:** Public
- **Query Parameters:**
  - `search` *(optional)*: Case-insensitive partial match (`ILIKE`) against `title` or `description` (`%`, `_`, and `\` wildcards are escaped safely). Results are ordered newest first (`created_at DESC, id DESC`).
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Events retrieved successfully",
    "data": [
      {
        "id": 1,
        "title": "TypeScript Advanced Architecture",
        "description": "Deep dive into enterprise TS patterns and modular design.",
        "category": "tech",
        "date": "2026-12-10T10:00:00.000Z",
        "location": "Dhaka Tech Hub",
        "total_seats": 50,
        "available_seats": 50,
        "price": "1500.00",
        "organizer_id": 1,
        "created_at": "2026-11-15T10:30:00.000Z",
        "updated_at": "2026-11-15T10:30:00.000Z"
      }
    ]
  }
  ```
  > Returns `"data": []` with status `200` when no events match.
- **Error Cases:** `400` Validation failure (e.g., null byte in `search`)

#### 5. Get Single Event by ID
- **Endpoint:** `GET /api/v1/events/:id`
- **Access:** Public
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Event retrieved successfully",
    "data": {
      "id": 1,
      "title": "TypeScript Advanced Architecture",
      "description": "Deep dive into enterprise TS patterns and modular design.",
      "category": "tech",
      "date": "2026-12-10T10:00:00.000Z",
      "location": "Dhaka Tech Hub",
      "total_seats": 50,
      "available_seats": 50,
      "price": "1500.00",
      "organizer_id": 1,
      "organizer": {
        "id": 1,
        "name": "Sarah Connor",
        "email": "sarah@eventhive.com"
      },
      "created_at": "2026-11-15T10:30:00.000Z",
      "updated_at": "2026-11-15T10:30:00.000Z"
    }
  }
  ```
- **Error Cases:** `400` Invalid event ID · `404` Event not found

#### 6. Update Event
- **Endpoint:** `PATCH /api/v1/events/:id`
- **Access:** Protected (`organizer` who created the event)
- **Headers:** `Authorization: Bearer <JWT_TOKEN>` or `Authorization: <JWT_TOKEN>`
- **Updatable Fields:** Any subset of `title`, `description`, `category`, `date`, `location`, `total_seats`, `price` (at least one field required).
- **Business Rules:**
  - Runs inside a transaction with `SELECT ... FOR UPDATE` on the event row.
  - Builds a parameterized `SET` clause for provided fields only.
  - When `total_seats` is updated, recalculates `available_seats = new_total_seats - sold` (where `sold` is the sum of `tickets_booked` for `confirmed` bookings). Rejects with `400` if `available_seats < 0`.
  - Price updates apply only to future bookings; existing bookings retain their stored `total_price`.
- **Request Body:**
  ```json
  {
    "title": "TypeScript Masterclass",
    "total_seats": 60
  }
  ```
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Event updated successfully",
    "data": {
      "id": 1,
      "title": "TypeScript Masterclass",
      "description": "Deep dive into enterprise TS patterns and modular design.",
      "category": "tech",
      "date": "2026-12-10T10:00:00.000Z",
      "location": "Dhaka Tech Hub",
      "total_seats": 60,
      "available_seats": 60,
      "price": "1500.00",
      "organizer_id": 1,
      "created_at": "2026-11-15T10:30:00.000Z",
      "updated_at": "2026-11-15T11:00:00.000Z"
    }
  }
  ```
- **Error Cases:** `400` Validation failure / empty body / `total_seats` below confirmed tickets sold · `401` · `403` Not event owner · `404` Event not found

#### 7. Delete Event
- **Endpoint:** `DELETE /api/v1/events/:id`
- **Access:** Protected (`organizer` who created the event)
- **Headers:** `Authorization: Bearer <JWT_TOKEN>` or `Authorization: <JWT_TOKEN>`
- **Business Rules:**
  - Checks existence (`404`) and ownership (`403`) under a row lock.
  - Prohibits deletion with `400 Bad Request` (`"Event has confirmed bookings"`) if any booking has status `confirmed`.
  - If only `cancelled` bookings exist (or none), deletes the event and removes `cancelled` bookings via `ON DELETE CASCADE`.
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Event deleted successfully",
    "data": null
  }
  ```
- **Error Cases:** `400` Invalid ID or event has confirmed bookings · `401` · `403` Not event owner · `404` Event not found

---

### Bookings Module

#### 8. Book Event Tickets
- **Endpoint:** `POST /api/v1/bookings`
- **Access:** Protected (`attendee` or `organizer`)
- **Headers:** `Authorization: Bearer <JWT_TOKEN>` or `Authorization: <JWT_TOKEN>`
- **Request Body:**
  ```json
  {
    "event_id": 1,
    "tickets_booked": 2
  }
  ```
- **Business Rules (Transactional with `FOR UPDATE` Lock):**
  1. Verify event exists (`404 Not Found`).
  2. Reject if `event.organizer_id === req.user.id` (`403 Forbidden`: `"Organizers cannot book their own events"`).
  3. Reject if `event.date <= now` (`400 Bad Request`: `"This event has already passed"`).
  4. Reject if `event.available_seats < tickets_booked` (`400 Bad Request`: `"Insufficient available seats for this event"`).
  5. Atomically decrement `events.available_seats` and insert booking with `status = 'confirmed'` and `total_price = event.price * tickets_booked`.
- **Success Response (`201 Created`):**
  ```json
  {
    "success": true,
    "message": "Tickets booked successfully",
    "data": {
      "id": 1,
      "event_id": 1,
      "attendee_id": 2,
      "tickets_booked": 2,
      "total_price": "3000.00",
      "status": "confirmed",
      "created_at": "2026-11-15T11:15:00.000Z",
      "updated_at": "2026-11-15T11:15:00.000Z"
    }
  }
  ```
- **Error Cases:** `400` Validation failure / event passed / insufficient seats · `401` · `403` Organizer booking own event · `404` Event not found

#### 9. Get User Bookings
- **Endpoint:** `GET /api/v1/bookings`
- **Access:** Protected (returns bookings belonging to `req.user.id`, ordered newest first by `created_at DESC, id DESC`, including cancelled bookings)
- **Headers:** `Authorization: Bearer <JWT_TOKEN>` or `Authorization: <JWT_TOKEN>`
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Bookings retrieved successfully",
    "data": [
      {
        "id": 1,
        "event": {
          "id": 1,
          "title": "TypeScript Masterclass",
          "date": "2026-12-10T10:00:00.000Z",
          "location": "Dhaka Tech Hub"
        },
        "tickets_booked": 2,
        "total_price": "3000.00",
        "status": "confirmed",
        "created_at": "2026-11-15T11:15:00.000Z"
      }
    ]
  }
  ```
  > Returns `"data": []` with status `200` when the user has no bookings.
- **Error Cases:** `401` Missing/invalid token

#### 10. Cancel Booking
- **Endpoint:** `PATCH /api/v1/bookings/:id/cancel`
- **Access:** Protected (booking owner)
- **Headers:** `Authorization: Bearer <JWT_TOKEN>` or `Authorization: <JWT_TOKEN>`
- **Business Rules (Transactional with Ordered Row Locks):**
  1. Look up the booking (`404` if missing, `403` if `attendee_id !== req.user.id`).
  2. Acquire event row lock first, then booking row lock (`FOR UPDATE`) to maintain consistent lock ordering across concurrent operations.
  3. Reject with `409 Conflict` if `status === 'cancelled'`.
  4. Reject with `400 Bad Request` if `event.date <= now`.
  5. Update booking status to `cancelled` and restore `tickets_booked` back to `events.available_seats`.
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Booking cancelled successfully",
    "data": {
      "id": 1,
      "event_id": 1,
      "attendee_id": 2,
      "tickets_booked": 2,
      "total_price": "3000.00",
      "status": "cancelled",
      "created_at": "2026-11-15T11:15:00.000Z",
      "updated_at": "2026-11-15T12:00:00.000Z"
    }
  }
  ```
- **Error Cases:** `400` Invalid ID / event already started · `401` · `403` Not booking owner · `404` Booking not found · `409` Already cancelled

---

## Response Patterns & HTTP Status Codes

### Standard Success Envelope

```json
{
  "success": true,
  "message": "Operation description",
  "data": {}
}
```

### Standard Error Envelope

Validation error (`400 Bad Request`, including malformed JSON bodies):

```json
{
  "success": false,
  "message": "Validation Error",
  "errors": [
    {
      "field": "tickets_booked",
      "message": "Must be at least 1"
    }
  ]
}
```

Business-rule or authorization error (`errors` omitted):

```json
{
  "success": false,
  "message": "Insufficient available seats for this event"
}
```

### HTTP Status Codes Reference

| Status Code | Meaning |
| :--- | :--- |
| `200 OK` | Successful `GET`, `PATCH`, or `DELETE` request |
| `201 Created` | Resource created (`POST /api/v1/auth/signup`, `POST /api/v1/events`, `POST /api/v1/bookings`) |
| `400 Bad Request` | Zod validation error, malformed JSON, past event booking/cancellation, insufficient seats, `total_seats` below sold tickets, or deleting an event with confirmed bookings |
| `401 Unauthorized` | Missing, malformed, invalid, or expired JWT token, or invalid login credentials |
| `403 Forbidden` | Insufficient role (`attendee` calling organizer route), non-owner mutating an event/booking, or organizer attempting to book their own event |
| `404 Not Found` | Route not found or target event/booking does not exist |
| `409 Conflict` | Duplicate email on registration or cancelling an already cancelled booking |
| `500 Internal Server Error` | Unhandled server or database error (logged server-side; safe generic message returned) |

---

## Production Deployment Notes

- **Database Hosting:** Compatible with managed PostgreSQL providers such as **NeonDB**, **Supabase**, or **Aiven**. Ensure `DATABASE_URL` includes required SSL parameters (e.g., `?sslmode=require`).
- **Build & Start Commands (Render / Railway / Vercel):**
  - Build command: `npm install && npm run build`
  - Start command: `npm start`
  - Configure `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, and `PORT` (provided automatically by most PaaS platforms) in environment settings.
- **CORS Origin:** [src/app.ts](src/app.ts) currently configures `corsOptions.origin` to `["http://localhost:3000"]`. Update that allowlist in [src/app.ts](src/app.ts) if browser-based frontends from another origin need direct access.
