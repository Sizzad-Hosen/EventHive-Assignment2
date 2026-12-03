import type { PoolClient } from "pg";

import { pool } from "../../config/db.js";
import type { BookingHistoryItem, BookingRow } from "./booking.types.js";
import type { CreateBookingInput } from "./booking.validation.js";

const bookingColumns = "id, event_id, attendee_id, tickets_booked, total_price, status, created_at, updated_at";

type BookingHistoryRow = Omit<BookingHistoryItem, "event"> & {
  event_id: number;
  title: string;
  date: Date;
  location: string;
};

type BookingReference = Pick<BookingRow, "event_id" | "attendee_id">;

export async function insertBooking(
  client: PoolClient, input: CreateBookingInput, attendeeId: number,
): Promise<BookingRow> {
  const { rows: [booking] } = await client.query<BookingRow>(
    `INSERT INTO bookings (event_id, attendee_id, tickets_booked, total_price, status)
     SELECT id, $2::integer, $3::integer, price * $3::integer, 'confirmed'
     FROM events WHERE id = $1
     RETURNING ${bookingColumns}`,
    [input.event_id, attendeeId, input.tickets_booked],
  );
  if (!booking) throw new Error("Booking insert returned no row");
  return booking;
}

export async function listBookings(attendeeId: number): Promise<BookingHistoryItem[]> {
  const { rows } = await pool.query<BookingHistoryRow>(
    `SELECT b.id, b.event_id, e.title, e.date, e.location,
            b.tickets_booked, b.total_price, b.status, b.created_at
     FROM bookings AS b
     INNER JOIN events AS e ON e.id = b.event_id
     WHERE b.attendee_id = $1
     ORDER BY b.created_at DESC, b.id DESC`,
    [attendeeId],
  );

  return rows.map(({ event_id, title, date, location, ...booking }) => ({
    ...booking,
    event: { id: event_id, title, date, location },
  }));
}

export async function findBookingReference(
  client: PoolClient, id: number,
): Promise<BookingReference | undefined> {
  const { rows } = await client.query<BookingReference>(
    "SELECT event_id, attendee_id FROM bookings WHERE id = $1",
    [id],
  );
  return rows[0];
}

export async function lockBooking(client: PoolClient, id: number): Promise<BookingRow | undefined> {
  const { rows } = await client.query<BookingRow>(
    `SELECT ${bookingColumns} FROM bookings WHERE id = $1 FOR UPDATE`,
    [id],
  );
  return rows[0];
}

export async function cancelBooking(client: PoolClient, id: number): Promise<BookingRow> {
  const { rows: [booking] } = await client.query<BookingRow>(
    `UPDATE bookings SET status = 'cancelled' WHERE id = $1 RETURNING ${bookingColumns}`,
    [id],
  );
  if (!booking) throw new Error("Booking cancellation returned no row");
  return booking;
}
