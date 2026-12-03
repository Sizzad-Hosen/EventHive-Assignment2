import { withTransaction } from "../../config/db.js";
import { AppError } from "../../utils/appError.js";
import type { AuthenticatedUser } from "../auth/auth.types.js";
import * as events from "./event.repository.js";
import type { EventRow } from "./event.types.js";
import type { CreateEventInput, UpdateEventInput } from "./event.validation.js";

function requireOwner(event: Pick<EventRow, "organizer_id"> | undefined, user: AuthenticatedUser): void {
  if (!event) throw new AppError(404, "Event not found");
  if (user.role !== "organizer" || event.organizer_id !== user.id) {
    throw new AppError(403, "Forbidden");
  }
}

const create = (input: CreateEventInput, organizerId: number) => events.insertEvent(input, organizerId);
const list = (search?: string) => events.listEvents(search);

const getById = async (id: number) => {
  const event = await events.findEventDetails(id);
  if (!event) throw new AppError(404, "Event not found");
  return event;
};

const update = (id: number, user: AuthenticatedUser, input: UpdateEventInput) =>
  withTransaction(async (client) => {
    requireOwner(await events.lockEvent(client, id), user);

    if (input.total_seats === undefined) return events.updateEvent(client, id, input);

    const sold = await events.countConfirmedTickets(client, id);
    const available_seats = input.total_seats - sold;
    if (available_seats < 0) {
      throw new AppError(400, "Total seats cannot be less than confirmed tickets sold");
    }

    return events.updateEvent(client, id, { ...input, available_seats });
  });

const remove = (id: number, user: AuthenticatedUser) =>
  withTransaction(async (client) => {
    requireOwner(await events.lockEvent(client, id), user);
    if (await events.hasConfirmedBookings(client, id)) {
      throw new AppError(400, "Event has confirmed bookings");
    }

    await events.deleteEvent(client, id);
  });

export const eventService = { create, list, getById, update, remove };
