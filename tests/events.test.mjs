import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import test from "node:test";

import jwt from "jsonwebtoken";

const TEST_JWT_SECRET = "eventhive-event-test-secret-that-never-leaves-this-process";
process.env.JWT_SECRET = TEST_JWT_SECRET;
process.env.JWT_EXPIRES_IN = "1h";
process.env.NODE_ENV = "test";

const [{ default: app }, { pool }, { eventHiveSchema }] = await Promise.all([
  import("../src/app.ts"),
  import("../src/config/db.ts"),
  import("../src/config/schema.ts"),
]);

const quoteIdentifier = (identifier) =>
  `"${identifier.replaceAll('"', '""')}"`;

const closeServer = async (server) => {
  if (!server?.listening) {
    return;
  }

  await new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections?.();
  });
};

const listen = async (requestListener) => {
  const server = createServer(requestListener);

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
};

const requestJson = async (
  baseUrl,
  method,
  path,
  { body, token } = {},
) => {
  const headers = {};
  if (body !== undefined) {
    headers["content-type"] = "application/json";
  }
  if (token !== undefined) {
    headers.authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });

  assert.match(
    response.headers.get("content-type") ?? "",
    /^application\/json\b/iu,
  );

  return { status: response.status, body: await response.json() };
};

const signToken = (user) =>
  jwt.sign({ id: user.id, role: user.role }, TEST_JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: "1h",
  });

test(
  "Event API PostgreSQL integration remains isolated and rollback-only",
  { concurrency: false },
  async (t) => {
    if (!process.env.DATABASE_URL?.trim()) {
      await pool.end();
      t.skip("DATABASE_URL is required for isolated PostgreSQL event tests");
      return;
    }

    let outerClient;
    try {
      outerClient = await pool.connect();
    } catch {
      await pool.end().catch(() => undefined);
      throw new Error("Could not connect to PostgreSQL for the event tests");
    }

    const originalPoolQuery = pool.query;
    const originalPoolConnect = pool.connect;
    let poolRedirected = false;
    let outerTransactionStarted = false;
    let server;

    t.after(async () => {
      await closeServer(server);

      if (poolRedirected) {
        pool.query = originalPoolQuery;
        pool.connect = originalPoolConnect;
      }

      if (outerTransactionStarted) {
        await outerClient.query("ROLLBACK").catch(() => undefined);
      }

      outerClient.release();
      await pool.end();
    });

    await outerClient.query("BEGIN");
    outerTransactionStarted = true;
    await outerClient.query("SET LOCAL statement_timeout = '15s'");

    const schemaName = `eventhive_test_${process.pid}_${randomUUID().replaceAll("-", "")}`;
    const schemaIdentifier = quoteIdentifier(schemaName);
    await outerClient.query(`CREATE SCHEMA ${schemaIdentifier}`);
    await outerClient.query(
      `SET LOCAL search_path TO ${schemaIdentifier}, pg_catalog`,
    );
    await outerClient.query(eventHiveSchema);

    let savepointSequence = 0;
    const createTestClient = () => {
      let savepoint;

      return {
        query: async (text, values) => {
          const command =
            typeof text === "string"
              ? text.trim().replace(/;$/u, "").toUpperCase()
              : "";

          if (command === "BEGIN") {
            assert.equal(savepoint, undefined, "nested BEGIN is not supported");
            savepoint = `eventhive_service_${++savepointSequence}`;
            return outerClient.query(`SAVEPOINT ${quoteIdentifier(savepoint)}`);
          }

          if (command === "COMMIT") {
            assert.ok(savepoint, "COMMIT requires an active test savepoint");
            const activeSavepoint = savepoint;
            savepoint = undefined;
            return outerClient.query(
              `RELEASE SAVEPOINT ${quoteIdentifier(activeSavepoint)}`,
            );
          }

          if (command === "ROLLBACK") {
            assert.ok(savepoint, "ROLLBACK requires an active test savepoint");
            const activeSavepoint = savepoint;
            await outerClient.query(
              `ROLLBACK TO SAVEPOINT ${quoteIdentifier(activeSavepoint)}`,
            );
            savepoint = undefined;
            return outerClient.query(
              `RELEASE SAVEPOINT ${quoteIdentifier(activeSavepoint)}`,
            );
          }

          return outerClient.query(text, values);
        },
        release: () => undefined,
      };
    };

    pool.query = (text, values) => outerClient.query(text, values);
    pool.connect = async () => createTestClient();
    poolRedirected = true;

    const listener = await listen(app);
    server = listener.server;
    const { baseUrl } = listener;

    const resetDatabase = async () => {
      await outerClient.query(
        "TRUNCATE TABLE bookings, events, users RESTART IDENTITY",
      );
    };

    const insertUser = async ({ name, email, role }) => {
      const { rows } = await outerClient.query(
        `INSERT INTO users (name, email, password, role)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, email, role`,
        [name, email, "unused-test-password-hash", role],
      );
      return rows[0];
    };

    const seedUsers = async () => ({
      organizer: await insertUser({
        name: "Sarah Organizer",
        email: "sarah.organizer@eventhive.test",
        role: "organizer",
      }),
      otherOrganizer: await insertUser({
        name: "Other Organizer",
        email: "other.organizer@eventhive.test",
        role: "organizer",
      }),
      attendee: await insertUser({
        name: "Alex Attendee",
        email: "alex.attendee@eventhive.test",
        role: "attendee",
      }),
    });

    const insertEvent = async ({
      organizerId,
      title = "TypeScript Advanced Architecture",
      description = "Deep dive into enterprise TypeScript patterns.",
      category = "tech",
      date = "2099-12-10T10:00:00.000Z",
      location = "Dhaka Tech Hub",
      totalSeats = 50,
      availableSeats = totalSeats,
      price = "1500.00",
      createdAt = "2026-01-01T00:00:00.000Z",
    }) => {
      const { rows } = await outerClient.query(
        `INSERT INTO events
           (title, description, category, date, location, total_seats,
            available_seats, price, organizer_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)
         RETURNING *`,
        [
          title,
          description,
          category,
          date,
          location,
          totalSeats,
          availableSeats,
          price,
          organizerId,
          createdAt,
        ],
      );
      return rows[0];
    };

    const insertBooking = async ({
      eventId,
      attendeeId,
      ticketsBooked,
      status,
      totalPrice = "100.00",
    }) => {
      const { rows } = await outerClient.query(
        `INSERT INTO bookings
           (event_id, attendee_id, tickets_booked, total_price, status)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [eventId, attendeeId, ticketsBooked, totalPrice, status],
      );
      return rows[0];
    };

    await t.test("GET list is public, newest-first, and searches title or description", async () => {
      await resetDatabase();
      const { organizer, otherOrganizer } = await seedUsers();
      const older = await insertEvent({
        organizerId: organizer.id,
        createdAt: "2026-01-01T00:00:00.000Z",
      });
      const newer = await insertEvent({
        organizerId: otherOrganizer.id,
        title: "Community Music Night",
        description: "An evening of live music.",
        category: "music",
        createdAt: "2026-02-01T00:00:00.000Z",
      });

      const list = await requestJson(baseUrl, "GET", "/api/v1/events");
      assert.equal(list.status, 200);
      assert.equal(list.body.success, true);
      assert.equal(list.body.message, "Events retrieved successfully");
      assert.deepEqual(
        list.body.data.map((event) => event.id),
        [newer.id, older.id],
      );

      const search = await requestJson(
        baseUrl,
        "GET",
        "/api/v1/events?search=TERPRISE",
      );
      assert.equal(search.status, 200);
      assert.equal(search.body.message, "Events retrieved successfully");
      assert.deepEqual(search.body.data.map((event) => event.id), [older.id]);

      for (const literal of ["%", "_", "\\"]) {
        const literalSearch = await requestJson(
          baseUrl,
          "GET",
          `/api/v1/events?search=${encodeURIComponent(literal)}`,
        );
        assert.equal(literalSearch.status, 200, `literal search: ${literal}`);
        assert.deepEqual(
          literalSearch.body.data,
          [],
          `search must treat ${literal} literally`,
        );
      }
    });

    await t.test("POST validates input and derives organizer_id only from JWT", async () => {
      await resetDatabase();
      const { organizer, otherOrganizer, attendee } = await seedUsers();
      const organizerToken = signToken(organizer);
      const validBody = {
        title: "TypeScript Advanced Architecture",
        description: "Deep dive into enterprise TS patterns and modular design.",
        category: "tech",
        date: "2099-12-10T10:00:00.000Z",
        location: "Dhaka Tech Hub",
        total_seats: 50,
        price: 1500,
      };

      const invalid = await requestJson(baseUrl, "POST", "/api/v1/events", {
        token: organizerToken,
        body: { ...validBody, total_seats: 0, price: -1 },
      });
      assert.equal(invalid.status, 400);
      assert.equal(invalid.body.success, false);
      assert.equal(invalid.body.message, "Validation Error");
      assert.ok(Array.isArray(invalid.body.errors));
      assert.ok(
        invalid.body.errors.some((error) => error.field === "total_seats"),
      );
      assert.ok(invalid.body.errors.some((error) => error.field === "price"));

      const attendeeAttempt = await requestJson(
        baseUrl,
        "POST",
        "/api/v1/events",
        { token: signToken(attendee), body: validBody },
      );
      assert.equal(attendeeAttempt.status, 403);
      assert.deepEqual(attendeeAttempt.body, {
        success: false,
        message: "Forbidden",
      });

      const created = await requestJson(baseUrl, "POST", "/api/v1/events", {
        token: organizerToken,
        body: { ...validBody, organizer_id: otherOrganizer.id },
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.success, true);
      assert.equal(created.body.message, "Event created successfully");
      assert.equal(created.body.data.organizer_id, organizer.id);
      assert.equal(created.body.data.total_seats, 50);
      assert.equal(created.body.data.available_seats, 50);
      assert.equal(created.body.data.price, "1500.00");

      const stored = await outerClient.query(
        "SELECT organizer_id FROM events WHERE id = $1",
        [created.body.data.id],
      );
      assert.equal(stored.rows[0].organizer_id, organizer.id);
    });

    await t.test("GET one includes organizer and distinguishes invalid and missing ids", async () => {
      await resetDatabase();
      const { organizer } = await seedUsers();
      const event = await insertEvent({ organizerId: organizer.id });

      const found = await requestJson(
        baseUrl,
        "GET",
        `/api/v1/events/${event.id}`,
      );
      assert.equal(found.status, 200);
      assert.equal(found.body.message, "Event retrieved successfully");
      assert.equal(found.body.data.id, event.id);
      assert.deepEqual(found.body.data.organizer, {
        id: organizer.id,
        name: organizer.name,
        email: organizer.email,
      });

      const invalid = await requestJson(
        baseUrl,
        "GET",
        "/api/v1/events/not-a-number",
      );
      assert.equal(invalid.status, 400);
      assert.equal(invalid.body.message, "Validation Error");

      const missing = await requestJson(
        baseUrl,
        "GET",
        "/api/v1/events/999999",
      );
      assert.equal(missing.status, 404);
      assert.deepEqual(missing.body, {
        success: false,
        message: "Event not found",
      });
    });

    await t.test("PATCH checks existence before ownership and recalculates confirmed seats", async () => {
      await resetDatabase();
      const { organizer, otherOrganizer, attendee } = await seedUsers();
      const event = await insertEvent({
        organizerId: organizer.id,
        availableSeats: 40,
        price: "99.50",
      });
      await insertBooking({
        eventId: event.id,
        attendeeId: attendee.id,
        ticketsBooked: 10,
        status: "confirmed",
        totalPrice: "995.00",
      });
      await insertBooking({
        eventId: event.id,
        attendeeId: attendee.id,
        ticketsBooked: 7,
        status: "cancelled",
        totalPrice: "696.50",
      });

      const otherToken = signToken(otherOrganizer);
      const missing = await requestJson(
        baseUrl,
        "PATCH",
        "/api/v1/events/999999",
        { token: otherToken, body: { title: "Missing" } },
      );
      assert.equal(missing.status, 404);
      assert.equal(missing.body.message, "Event not found");

      const forbidden = await requestJson(
        baseUrl,
        "PATCH",
        `/api/v1/events/${event.id}`,
        { token: otherToken, body: { title: "Not yours" } },
      );
      assert.equal(forbidden.status, 403);
      assert.deepEqual(forbidden.body, {
        success: false,
        message: "Forbidden",
      });

      const tooSmall = await requestJson(
        baseUrl,
        "PATCH",
        `/api/v1/events/${event.id}`,
        { token: signToken(organizer), body: { total_seats: 9 } },
      );
      assert.equal(tooSmall.status, 400);
      assert.deepEqual(tooSmall.body, {
        success: false,
        message: "Total seats cannot be less than confirmed tickets sold",
      });

      const updated = await requestJson(
        baseUrl,
        "PATCH",
        `/api/v1/events/${event.id}`,
        {
          token: signToken(organizer),
          body: { title: "TypeScript Masterclass", total_seats: 60 },
        },
      );
      assert.equal(updated.status, 200);
      assert.equal(updated.body.message, "Event updated successfully");
      assert.equal(updated.body.data.title, "TypeScript Masterclass");
      assert.equal(updated.body.data.total_seats, 60);
      assert.equal(updated.body.data.available_seats, 50);
      assert.equal(updated.body.data.price, "99.50");

      const stored = await outerClient.query(
        "SELECT total_seats, available_seats, price FROM events WHERE id = $1",
        [event.id],
      );
      assert.deepEqual(stored.rows[0], {
        total_seats: 60,
        available_seats: 50,
        price: "99.50",
      });
    });

    await t.test("DELETE blocks confirmed bookings and cascades cancelled history", async () => {
      await resetDatabase();
      const { organizer, otherOrganizer, attendee } = await seedUsers();
      const confirmedEvent = await insertEvent({
        organizerId: organizer.id,
        title: "Confirmed Booking Event",
        availableSeats: 48,
      });
      await insertBooking({
        eventId: confirmedEvent.id,
        attendeeId: attendee.id,
        ticketsBooked: 2,
        status: "confirmed",
        totalPrice: "3000.00",
      });
      const cancelledEvent = await insertEvent({
        organizerId: organizer.id,
        title: "Cancelled Booking Event",
      });
      const cancelledBooking = await insertBooking({
        eventId: cancelledEvent.id,
        attendeeId: attendee.id,
        ticketsBooked: 3,
        status: "cancelled",
        totalPrice: "4500.00",
      });
      const ownedEvent = await insertEvent({
        organizerId: organizer.id,
        title: "Ownership Event",
      });

      const otherToken = signToken(otherOrganizer);
      const missing = await requestJson(
        baseUrl,
        "DELETE",
        "/api/v1/events/999999",
        { token: otherToken },
      );
      assert.equal(missing.status, 404);
      assert.equal(missing.body.message, "Event not found");

      const forbidden = await requestJson(
        baseUrl,
        "DELETE",
        `/api/v1/events/${ownedEvent.id}`,
        { token: otherToken },
      );
      assert.equal(forbidden.status, 403);
      assert.equal(forbidden.body.message, "Forbidden");

      const blocked = await requestJson(
        baseUrl,
        "DELETE",
        `/api/v1/events/${confirmedEvent.id}`,
        { token: signToken(organizer) },
      );
      assert.equal(blocked.status, 400);
      assert.deepEqual(blocked.body, {
        success: false,
        message: "Event has confirmed bookings",
      });
      const confirmedStillExists = await outerClient.query(
        "SELECT 1 FROM events WHERE id = $1",
        [confirmedEvent.id],
      );
      assert.equal(confirmedStillExists.rowCount, 1);

      const deleted = await requestJson(
        baseUrl,
        "DELETE",
        `/api/v1/events/${cancelledEvent.id}`,
        { token: signToken(organizer) },
      );
      assert.equal(deleted.status, 200);
      assert.deepEqual(deleted.body, {
        success: true,
        message: "Event deleted successfully",
        data: null,
      });

      const remaining = await outerClient.query(
        `SELECT
           (SELECT COUNT(*)::int FROM events WHERE id = $1) AS event_count,
           (SELECT COUNT(*)::int FROM bookings WHERE id = $2) AS booking_count`,
        [cancelledEvent.id, cancelledBooking.id],
      );
      assert.deepEqual(remaining.rows[0], {
        event_count: 0,
        booking_count: 0,
      });
    });
  },
);
