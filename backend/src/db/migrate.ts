import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";
import { TIERS } from "../domain/tiers.js";

// tickets created per tier
const INVENTORY: Record<string, number> = { VIP: 50, FRONT_ROW: 100, GA: 500 };

async function main() {
  const sql = readFileSync(fileURLToPath(new URL("./schema.sql", import.meta.url)), "utf8");
  await pool.query(sql);
  for (const t of TIERS) {
    await pool.query(
      `INSERT INTO tiers (code, name, price_cents) VALUES ($1,$2,$3)
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, price_cents = EXCLUDED.price_cents`,
      [t.code, t.name, t.priceCents],
    );
    // only seed a tier if it has no tickets yet
    await pool.query(
      `INSERT INTO tickets (tier) SELECT $1 FROM generate_series(1, $2)
       WHERE NOT EXISTS (SELECT 1 FROM tickets WHERE tier = $1)`,
      [t.code, INVENTORY[t.code]],
    );
  }
  console.log("migration + seed complete");
  await pool.end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
