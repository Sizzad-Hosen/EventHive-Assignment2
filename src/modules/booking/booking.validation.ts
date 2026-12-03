import { z } from "zod";

const maxPgInteger = 2_147_483_647;
const positiveInteger = z.number().int().min(1, "Must be at least 1").max(maxPgInteger);

export const createBookingBody = z.object({
  event_id: positiveInteger,
  tickets_booked: positiveInteger,
});

export const bookingIdParams = z.object({
  id: z.string().refine(
    (value) => /^\d+$/u.test(value) && Number(value) > 0 && Number(value) <= maxPgInteger,
    "Booking ID must be a positive integer",
  ),
});

export type CreateBookingInput = z.infer<typeof createBookingBody>;
