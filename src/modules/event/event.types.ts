export type EventRow = {
  id: number;
  title: string;
  description: string;
  category: string;
  date: Date;
  location: string;
  total_seats: number;
  available_seats: number;
  price: string;
  organizer_id: number;
  created_at: Date;
  updated_at: Date;
};

export type EventDetails = EventRow & {
  organizer: { id: number; name: string; email: string };
};
