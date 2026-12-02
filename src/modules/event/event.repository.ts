import type { PoolClient } from "pg";

import { pool } from "../../config/db.js";
import type { EventDetails, EventRow } from "./event.types.js";
import type { CreateEventInput, UpdateEventInput } from "./event.validation.js";

const eventFields = [
  "id", "title", "description", "category", "date", "location", "total_seats",
  "available_seats", "price", "organizer_id", "created_at", "updated_at",
] as const;
const eventColumns = eventFields.join(", ");
const detailColumns = eventFields.map((field) => `e.${field}`).join(", ");

type EventChanges = UpdateEventInput & { available_seats?: number };
type EventOwner = Pick<EventRow, "organizer_id">;

const updatableFields = [
  "title", "description", "category", "date", "location", "total_seats", "price",
  "available_seats",
] as const satisfies readonly (keyof EventChanges)[];

export async function insertEvent(input: CreateEventInput, organizerId: number): Promise<EventRow> {
  const { rows: [event] } = await pool.query<EventRow>(
    `INSERT INTO events (title, description, category, date, location, total_seats,
                         available_seats, price, organizer_id)
     VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8)
     RETURNING ${eventColumns}`,
    [input.title, input.description, input.category, input.date, input.location,
      input.total_seats, input.price, organizerId],
  );
  if (!event) throw new Error("Event insert returned no row");
  return event;
}

export async function listEvents(search?: string): Promise<EventRow[]> {
  const order = "ORDER BY created_at DESC, id DESC";
  if (!search) {
    const { rows } = await pool.query<EventRow>(`SELECT ${eventColumns} FROM events ${order}`);
    return rows;
  }

  const pattern = `%${search.replace(/[\\%_]/gu, "\\$&")}%`;
  const { rows } = await pool.query<EventRow>(
    `SELECT ${eventColumns} FROM events
     WHERE title ILIKE $1 OR description ILIKE $1
     ${order}`,
    [pattern],
  );
  return rows;
}

export async function findEventDetails(id: number): Promise<EventDetails | undefined> {
  const { rows } = await pool.query<EventDetails>(
    `SELECT ${detailColumns},
            json_build_object('id', u.id, 'name', u.name, 'email', u.email) AS organizer
     FROM events AS e
     INNER JOIN users AS u ON u.id = e.organizer_id
     WHERE e.id = $1`,
    [id],
  );
  return rows[0];
}

export async function withEventTransaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let discardClient = false;
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => { discardClient = true; });
    throw error;
  } finally {
    client.release(discardClient);
  }
}

export async function lockEvent(client: PoolClient, id: number): Promise<EventOwner | undefined> {
  const { rows } = await client.query<EventOwner>(
    "SELECT organizer_id FROM events WHERE id = $1 FOR UPDATE",
    [id],
  );
  return rows[0];
}

export async function countConfirmedTickets(client: PoolClient, id: number): Promise<number> {
  const { rows } = await client.query<{ sold: string }>(
    `SELECT COALESCE(SUM(tickets_booked), 0) AS sold
     FROM bookings WHERE event_id = $1 AND status = 'confirmed'`,
    [id],
  );
  return Number(rows[0]?.sold ?? 0);
}

export async function updateEvent(
  client: PoolClient, id: number, changes: EventChanges,
): Promise<EventRow> {
  const values: Array<string | number> = [];
  const assignments: string[] = [];

  for (const field of updatableFields) {
    const value = changes[field];
    if (value !== undefined) {
      values.push(value);
      assignments.push(`${field} = $${values.length}`);
    }
  }

  values.push(id);
  const { rows: [event] } = await client.query<EventRow>(
    `UPDATE events SET ${assignments.join(", ")}
     WHERE id = $${values.length} RETURNING ${eventColumns}`,
    values,
  );
  if (!event) throw new Error("Event update returned no row");
  return event;
}

export async function hasConfirmedBookings(client: PoolClient, id: number): Promise<boolean> {
  const { rows } = await client.query(
    "SELECT 1 FROM bookings WHERE event_id = $1 AND status = 'confirmed' LIMIT 1",
    [id],
  );
  return rows.length > 0;
}

export async function deleteEvent(client: PoolClient, id: number): Promise<void> {
  await client.query("DELETE FROM events WHERE id = $1", [id]);
}
