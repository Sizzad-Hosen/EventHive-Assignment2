export const eventHiveSchema = `
  -- Serialize schema initialization if two instances start at the same time.
  SELECT pg_advisory_xact_lock(1884447664, 1);

  -- CREATE TABLE IF NOT EXISTS cannot upgrade the former users table.
  DO $$
  BEGIN
    IF EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = to_regclass('users') AND attname = 'is_active' AND NOT attisdropped
    ) THEN
      RAISE EXCEPTION 'Archive the legacy users table before initializing EventHive';
    END IF;
  END;
  $$;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'attendee',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT users_role_check CHECK (role IN ('attendee', 'organizer'))
  );

  CREATE TABLE IF NOT EXISTS events (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    date TIMESTAMPTZ NOT NULL,
    location TEXT NOT NULL,
    total_seats INTEGER NOT NULL,
    available_seats INTEGER NOT NULL,
    price NUMERIC(12, 2) NOT NULL,
    organizer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT events_total_seats_check CHECK (total_seats > 0),
    CONSTRAINT events_available_seats_check
      CHECK (available_seats BETWEEN 0 AND total_seats),
    CONSTRAINT events_price_check CHECK (price >= 0 AND price <> 'NaN'::NUMERIC)
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    attendee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    tickets_booked INTEGER NOT NULL,
    total_price NUMERIC(22, 2) NOT NULL,
    status TEXT NOT NULL DEFAULT 'confirmed',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT bookings_tickets_booked_check CHECK (tickets_booked > 0),
    CONSTRAINT bookings_total_price_check
      CHECK (total_price >= 0 AND total_price <> 'NaN'::NUMERIC),
    CONSTRAINT bookings_status_check CHECK (status IN ('confirmed', 'cancelled'))
  );

  CREATE INDEX IF NOT EXISTS events_organizer_id_idx ON events (organizer_id);
  CREATE INDEX IF NOT EXISTS events_created_at_idx ON events (created_at DESC);
  CREATE INDEX IF NOT EXISTS bookings_event_status_idx ON bookings (event_id, status);
  CREATE INDEX IF NOT EXISTS bookings_attendee_created_at_idx
    ON bookings (attendee_id, created_at DESC);

  CREATE OR REPLACE FUNCTION eventhive_touch_updated_at()
  RETURNS TRIGGER LANGUAGE plpgsql AS $$
  BEGIN
    NEW.updated_at := clock_timestamp();
    RETURN NEW;
  END;
  $$;

  CREATE OR REPLACE TRIGGER users_touch_updated_at
    BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION eventhive_touch_updated_at();
  CREATE OR REPLACE TRIGGER events_touch_updated_at
    BEFORE UPDATE ON events FOR EACH ROW EXECUTE FUNCTION eventhive_touch_updated_at();
  CREATE OR REPLACE TRIGGER bookings_touch_updated_at
    BEFORE UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION eventhive_touch_updated_at();

  -- Run before the foreign key can cascade to the bookings.
  CREATE OR REPLACE FUNCTION eventhive_guard_event_deletion()
  RETURNS TRIGGER LANGUAGE plpgsql AS $$
  BEGIN
    IF EXISTS (SELECT 1 FROM bookings WHERE event_id = OLD.id AND status = 'confirmed') THEN
      RAISE EXCEPTION 'Event has confirmed bookings' USING ERRCODE = '23503';
    END IF;
    RETURN OLD;
  END;
  $$;

  CREATE OR REPLACE TRIGGER events_guard_deletion
    BEFORE DELETE ON events FOR EACH ROW EXECUTE FUNCTION eventhive_guard_event_deletion();
`;
