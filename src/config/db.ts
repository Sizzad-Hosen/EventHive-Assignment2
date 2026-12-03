import { Pool, type PoolClient } from "pg";

import config from "./index.js";
import { eventHiveSchema } from "./schema.js";

export const pool = new Pool({
  connectionString: config.connection_string,
});

export async function withTransaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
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

let schemaReady: Promise<void> | undefined;

export async function initDB(): Promise<void> {
  await withTransaction((client) => client.query(eventHiveSchema));
  console.log("EventHive database schema is ready.");
}

export function ensureDB(): Promise<void> {
  if (!schemaReady) {
    schemaReady = initDB().catch((error: unknown) => {
      schemaReady = undefined;
      throw error;
    });
  }
  return schemaReady;
}
