import { z } from "zod";

const maxPgInteger = 2_147_483_647;
const text = z.string().refine((value) => !value.includes("\0"), "Null characters are not allowed");
const requiredText = text.trim().min(1, "Required");
const eventDate = z.iso.datetime({ offset: true }).transform((value, context) => {
  const date = new Date(value);
  const year = date.getUTCFullYear();
  if (!Number.isFinite(year) || year < 1 || year > 9999) {
    context.addIssue({ code: "custom", message: "Date must be a valid timestamp" });
    return z.NEVER;
  }
  return date.toISOString();
});

export const createEventBody = z.object({
  title: requiredText,
  description: requiredText,
  category: requiredText,
  date: eventDate,
  location: requiredText,
  total_seats: z.number().int().positive().max(maxPgInteger),
  price: z.number().nonnegative().max(9_999_999_999.99).multipleOf(0.01),
});

export const updateEventBody = createEventBody.partial().refine(
  (body) => Object.keys(body).length > 0,
  "Provide at least one updatable field",
);

export const eventIdParams = z.object({
  id: z.string().refine(
    (value) => /^\d+$/u.test(value) && Number(value) > 0 && Number(value) <= maxPgInteger,
    "Event ID must be a positive integer",
  ),
});

export const eventListQuery = z.object({ search: text.optional() });

export type CreateEventInput = z.infer<typeof createEventBody>;
export type UpdateEventInput = z.infer<typeof updateEventBody>;
export type EventListQuery = z.infer<typeof eventListQuery>;
