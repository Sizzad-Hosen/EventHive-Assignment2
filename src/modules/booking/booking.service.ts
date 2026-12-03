import { withTransaction } from "../../config/db.js";
import { AppError } from "../../utils/appError.js";
import { changeAvailableSeats, lockEvent } from "../event/event.repository.js";
import * as bookings from "./booking.repository.js";
import type { BookingRow } from "./booking.types.js";
import type { CreateBookingInput } from "./booking.validation.js";

function requireOwnedBooking<T extends Pick<BookingRow, "attendee_id">>(
  booking: T | undefined, attendeeId: number,
): T {
  if (!booking) throw new AppError(404, "Booking not found");
  if (booking.attendee_id !== attendeeId) throw new AppError(403, "Forbidden");
  return booking;
}

const create = (input: CreateBookingInput, attendeeId: number) =>
  withTransaction(async (client) => {
    const event = await lockEvent(client, input.event_id);
    if (!event) throw new AppError(404, "Event not found");
    if (event.organizer_id === attendeeId) {
      throw new AppError(403, "Organizers cannot book their own events");
    }
    if (event.date.getTime() <= Date.now()) {
      throw new AppError(400, "This event has already passed");
    }
    if (event.available_seats < input.tickets_booked) {
      throw new AppError(400, "Insufficient available seats for this event");
    }

    await changeAvailableSeats(client, input.event_id, -input.tickets_booked);
    return bookings.insertBooking(client, input, attendeeId);
  });

const list = (attendeeId: number) => bookings.listBookings(attendeeId);

const cancel = (id: number, attendeeId: number) =>
  withTransaction(async (client) => {
    const booking = requireOwnedBooking(await bookings.findBookingReference(client, id), attendeeId);

    // Lock the event first, as creation, capacity updates and deletion do.
    const event = await lockEvent(client, booking.event_id);
    if (!event) throw new AppError(404, "Booking not found");

    const current = requireOwnedBooking(await bookings.lockBooking(client, id), attendeeId);
    if (current.status === "cancelled") throw new AppError(409, "Booking is already cancelled");
    if (event.date.getTime() <= Date.now()) {
      throw new AppError(400, "Cannot cancel a booking after the event has started");
    }

    const cancelled = await bookings.cancelBooking(client, id);
    await changeAvailableSeats(client, current.event_id, current.tickets_booked);
    return cancelled;
  });

export const bookingService = { create, list, cancel };
