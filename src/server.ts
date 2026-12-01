import app from "./app.js";
import config from "./config";
import { initDB } from "./config/db.js";

const main = async () => {
  await initDB();
  app.listen(config.port, () => {
    console.log(`The Express server is running on the port ${config.port}`);
  });
};

main();