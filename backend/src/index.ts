import { createApp } from "./app.js";
import { config } from "./config.js";
import { pool } from "./db/pool.js";

async function main() {
  try {
    const { rows } = await pool.query("SELECT current_database() AS db, current_user AS usr");
    console.log(
      `[db] connected to ${config.db.host}:${config.db.port}/${rows[0].db} as ${rows[0].usr}`,
    );
  } catch (e) {
    console.error(
      `[db] CONNECTION FAILED (${config.db.host}:${config.db.port}/${config.db.database} as ${config.db.user}):`,
      (e as Error).message,
    );
    process.exit(1);
  }
  createApp().listen(config.port, () => console.log(`[api] listening on :${config.port}`));
}
main();
