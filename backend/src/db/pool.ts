import pg from "pg";
import { config } from "../config.js";

export const pool = new pg.Pool({ ...config.db, max: 20 });

// runs fn inside a transaction, rolls back if it throws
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
