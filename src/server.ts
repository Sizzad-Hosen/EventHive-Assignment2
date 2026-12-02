import app from "./app.js";
import config from "./config/index.js";
import { initDB, pool } from "./config/db.js";

const main = async () => {
  await initDB();
  app.listen(config.port, () => {
    console.log(`The Express server is running on the port ${config.port}`);
  });
};

void main().catch(async (error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown error";
  console.error(`Could not initialize the EventHive database: ${message}`);
  process.exitCode = 1;
  await pool.end();
});
