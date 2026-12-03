# EventHive API

EventHive is a modular RESTful backend for community event management and seat-count ticket booking, built with **Express 5**, **TypeScript** (strict mode), and **PostgreSQL** (`pg.Pool` with raw parameterized SQL and row-level transactions). It uses a layered `route → controller → service → repository` architecture with Zod request validation, `bcrypt` password hashing, and stateless `HS256` JWT authentication for `attendee` and `organizer` roles.

- **Live Deployment URL:** `TBD` *(add your deployed Render, Railway, or Vercel URL)*
- **Interview Video Links:**
  - **JWT Authentication Flow:** https://drive.google.com/drive/u/0/folders/1QEs9w_6CfRxTnpE_Pfi45mCun2WPIZMF
  - **Role-Based Authorization (RBAC):** https://drive.google.com/file/d/1b-Zosx1232_UNEbMFmOBhhAMAomtGefF/view?usp=sharing
- **Repository:** https://github.com/Sizzad-Hosen/EventHive-Assignment2

---

## Setup Instructions

### Prerequisites

- **Node.js** `22.x` or `24.x`
- **npm**
- **PostgreSQL** database (e.g., NeonDB, Supabase, Aiven, or local PostgreSQL)

### Installation & Running

1. **Clone and install dependencies:**
   ```bash
   git clone https://github.com/Sizzad-Hosen/EventHive-Assignment2.git
   cd EventHive-Assignment2
   npm install
   ```

2. **Create `.env` from `.env.example`:**
   ```powershell
   # Windows (PowerShell)
   Copy-Item .env.example .env
   ```
   ```bash
   # macOS / Linux
   cp .env.example .env
   ```

3. **Run in development or production:**
   ```bash
   # Development (hot reload)
   npm run dev

   # Type-check, build, and run production output
   npm run type-check
   npm run build
   npm start
   ```

On startup, the server connects to PostgreSQL, initializes the `users`, `events`, and `bookings` tables with constraints and triggers automatically, and begins listening on `PORT`.

---

## Environment Variables (`.env.example`)

Copy [.env.example](.env.example) to `.env` and replace all placeholder values (never commit `.env`):

```env
# Copy this file to .env and replace every placeholder before running the API.
DATABASE_URL=postgresql://username:password@your-neon-host/database_name?sslmode=require
JWT_SECRET=replace_with_a_long_random_secret
JWT_EXPIRES_IN=7d
PORT=5000
```

| Variable | Description |
| :--- | :--- |
| `DATABASE_URL` | PostgreSQL connection string (keep `?sslmode=require` for hosted providers such as NeonDB) |
| `JWT_SECRET` | Secret key used to sign and verify `HS256` JWT tokens |
| `JWT_EXPIRES_IN` | Token expiration lifetime (defaults to `7d` if omitted) |
| `PORT` | Port the HTTP server binds to (e.g., `5000`) |

---

## API Endpoint Documentation

- **Base Path:** `/api/v1`
- **Auth Header:** Protected routes accept `Authorization: Bearer <JWT_TOKEN>` or `Authorization: <JWT_TOKEN>`
- **Response Format:**
  - Success: `{ "success": true, "message": "...", "data": ... }`
  - Error: `{ "success": false, "message": "...", "errors": [{ "field": "...", "message": "..." }] }` (`errors` is included for validation failures)

### Endpoints Overview

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | API root / health check |
| `POST` | `/api/v1/auth/signup` | Public | Register an `attendee` or `organizer` |
| `POST` | `/api/v1/auth/login` | Public | Authenticate user and return JWT |
| `POST` | `/api/v1/events` | Organizer | Create a new event |
| `GET` | `/api/v1/events` | Public | List events (optional `?search=`) |
| `GET` | `/api/v1/events/:id` | Public | Get event details with organizer info |
| `PATCH` | `/api/v1/events/:id` | Owner (`organizer`) | Partially update an event |
| `DELETE` | `/api/v1/events/:id` | Owner (`organizer`) | Delete an event with no confirmed bookings |
| `POST` | `/api/v1/bookings` | Authenticated | Book seats for an upcoming event |
| `GET` | `/api/v1/bookings` | Authenticated | List current user's booking history |
| `PATCH` | `/api/v1/bookings/:id/cancel` | Owner | Cancel an upcoming booking and restore seats |

---

### Health Check

#### `GET /`
- **Access:** Public
- **Success (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "This is the EventHive API",
    "author": "Sizzad"
  }
  ```

---

### Authentication

#### 1. User Registration — `POST /api/v1/auth/signup`
- **Access:** Public
- **Body Notes:** `role` is optional and defaults to `"attendee"` (allowed: `"attendee"`, `"organizer"`). Password max length is 72 UTF-8 bytes.
- **Request Body:**
  ```json
  {
    "name": "Sarah Connor",
    "email": "sarah@eventhive.com",
    "password": "securePassword123",
    "role": "organizer"
  }
  ```
- **Success (`201 Created`):**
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
- **Errors:** `400` Validation error · `409` Email already registered

#### 2. User Login — `POST /api/v1/auth/login`
- **Access:** Public (returns `Cache-Control: no-store`)
- **Request Body:**
  ```json
  {
    "email": "sarah@eventhive.com",
    "password": "securePassword123"
  }
  ```
- **Success (`200 OK`):**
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
- **Errors:** `400` Validation error · `401` Invalid email or password

---

### Events

#### 3. Create Event — `POST /api/v1/events`
- **Access:** Protected (`organizer` role only)
- **Headers:** `Authorization: Bearer <JWT_TOKEN>`
- **Body Notes:** `date` must be an ISO 8601 datetime with timezone offset (e.g., `2026-12-10T10:00:00.000Z`). `total_seats` must be a positive integer; `price` must be `>= 0` in `0.01` increments. `available_seats` initializes to `total_seats`.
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
- **Success (`201 Created`):**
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
- **Errors:** `400` Validation error · `401` Unauthorized · `403` Forbidden (not an organizer)

#### 4. Get All Events — `GET /api/v1/events`
- **Access:** Public
- **Query Params:** Optional `?search=<term>` performs a case-insensitive partial match (`ILIKE`) on `title` or `description`. Ordered newest first.
- **Success (`200 OK`):**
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
- **Errors:** `400` Invalid query parameter

#### 5. Get Single Event — `GET /api/v1/events/:id`
- **Access:** Public
- **Success (`200 OK`):**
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
- **Errors:** `400` Invalid ID · `404` Event not found

#### 6. Update Event — `PATCH /api/v1/events/:id`
- **Access:** Protected (`organizer` who owns the event)
- **Headers:** `Authorization: Bearer <JWT_TOKEN>`
- **Rules:** Provide at least one of `title`, `description`, `category`, `date`, `location`, `total_seats`, `price`. Updating `total_seats` recalculates `available_seats = total_seats - confirmed_tickets_sold` (rejected with `400` if negative). Price updates affect future bookings only.
- **Request Body:**
  ```json
  {
    "title": "TypeScript Masterclass",
    "total_seats": 60
  }
  ```
- **Success (`200 OK`):**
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
- **Errors:** `400` Validation error / empty body / capacity below sold seats · `401` Unauthorized · `403` Forbidden · `404` Event not found

#### 7. Delete Event — `DELETE /api/v1/events/:id`
- **Access:** Protected (`organizer` who owns the event)
- **Headers:** `Authorization: Bearer <JWT_TOKEN>`
- **Rules:** Blocked with `400` if any booking has status `confirmed`. Eligible deletions also cascade-delete remaining `cancelled` bookings.
- **Success (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Event deleted successfully",
    "data": null
  }
  ```
- **Errors:** `400` Invalid ID / event has confirmed bookings · `401` Unauthorized · `403` Forbidden · `404` Event not found

---

### Bookings

#### 8. Book Event Tickets — `POST /api/v1/bookings`
- **Access:** Protected (`attendee` or `organizer`, excluding the event's own organizer)
- **Headers:** `Authorization: Bearer <JWT_TOKEN>`
- **Rules:** Locks the event row in a transaction, verifies the event is in the future and has sufficient `available_seats`, decrements `available_seats`, and computes `total_price = event.price * tickets_booked`.
- **Request Body:**
  ```json
  {
    "event_id": 1,
    "tickets_booked": 2
  }
  ```
- **Success (`201 Created`):**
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
- **Errors:** `400` Validation error / event passed / insufficient seats · `401` Unauthorized · `403` Organizer booking own event · `404` Event not found

#### 9. Get User Bookings — `GET /api/v1/bookings`
- **Access:** Protected (returns the authenticated user's bookings, newest first)
- **Headers:** `Authorization: Bearer <JWT_TOKEN>`
- **Success (`200 OK`):**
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
- **Errors:** `401` Unauthorized

#### 10. Cancel Booking — `PATCH /api/v1/bookings/:id/cancel`
- **Access:** Protected (booking owner)
- **Headers:** `Authorization: Bearer <JWT_TOKEN>`
- **Rules:** Cannot cancel an already cancelled booking (`409`) or a booking whose event has already started (`400`). Sets `status` to `"cancelled"` and restores `tickets_booked` to `events.available_seats`.
- **Success (`200 OK`):**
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
- **Errors:** `400` Invalid ID / event already started · `401` Unauthorized · `403` Forbidden · `404` Booking not found · `409` Already cancelled
