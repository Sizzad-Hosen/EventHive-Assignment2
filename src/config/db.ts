import { Pool } from "pg";

import config from "./index.js";
import { eventHiveSchema } from "./schema.js";

export const pool = new Pool({
  connectionString: config.connection_string,
});

export async function initDB(): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(eventHiveSchema);
    await client.query("COMMIT");
    console.log("EventHive database schema is ready.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
