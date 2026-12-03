import type { EventRow } from "../event/event.types.js";

export type BookingRow = {
  id: number;
  event_id: number;
  attendee_id: number;
  tickets_booked: number;
  total_price: string;
  status: "confirmed" | "cancelled";
  created_at: Date;
  updated_at: Date;
};

export type BookingHistoryItem = Pick<
  BookingRow, "id" | "tickets_booked" | "total_price" | "status" | "created_at"
> & {
  event: Pick<EventRow, "id" | "title" | "date" | "location">;
};
