// needs the database running and migrated (npm run migrate)
import { randomUUID } from "node:crypto";
import { describe, it, expect, afterAll } from "vitest";
import { pool } from "../../db/pool.js";
import { createBooking } from "./booking.service.js";

describe("no double-booking", () => {
  afterAll(() => pool.end());

  it("never sells more VIP tickets than exist under concurrent requests", async () => {
    const {
      rows: [{ n: before }],
    } = await pool.query(
      `SELECT COUNT(*)::int n FROM tickets WHERE tier='VIP' AND booking_id IS NULL`,
    );
    const attempts = before + 20;
    const results = await Promise.allSettled(
      Array.from({ length: attempts }, (_, i) =>
        createBooking({
          userId: `u${i}`,
          idempotencyKey: randomUUID(),
          items: [{ tier: "VIP", quantity: 1 }],
          customer: {
            name: "Test User",
            email: `u${i}@example.com`,
            phone: "+14155552671",
            country: "US",
          },
        }),
      ),
    );
    const ok = results.filter((r) => r.status === "fulfilled").length;
    const {
      rows: [{ n: after }],
    } = await pool.query(
      `SELECT COUNT(*)::int n FROM tickets WHERE tier='VIP' AND booking_id IS NULL`,
    );
    expect(ok).toBeLessThanOrEqual(before);
    expect(before - after).toBe(ok);
  });
});
