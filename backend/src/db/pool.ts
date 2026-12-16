import pg from "pg";
import { config } from "../config.js";

// Pool size is a scaling knob: keep (instances * max) below Postgres max_connections,
// or put PgBouncer in front (see README).
export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 20 });

/** Run `fn` in a transaction; commits on success, rolls back on any throw. */
export async function withTransaction<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
