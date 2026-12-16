import { withTransaction } from "../../db/pool.js";
import { HttpError } from "../../middleware/errors.js";
import { TIERS, type TierCode } from "../../domain/tiers.js";
import { simulatePayment } from "./payment.js";

export interface BookingRequest {
  userId: string;
  idempotencyKey: string;
  items: { tier: TierCode; quantity: number }[];
}

export interface BookingResult {
  bookingId: string;
  totalCents: number;
  items: { tier: TierCode; quantity: number }[];
  replayed: boolean;
}

/**
 * CONCURRENCY MODEL (prevents double-booking)
 *
 * Everything runs in ONE Postgres transaction:
 *  1. Idempotency: INSERT booking ... ON CONFLICT (user_id, idempotency_key) DO NOTHING.
 *     If the key already exists we return the original booking -> retries/double-clicks are safe.
 *  2. For each tier we pick N free tickets with `FOR UPDATE SKIP LOCKED`. Two concurrent
 *     transactions can never lock (and therefore never claim) the same ticket row; the loser
 *     simply skips to other rows, or sees too few and fails with 409.
 *  3. Tiers are processed in sorted order so multi-tier requests cannot deadlock.
 *  4. Tickets are claimed by UPDATE ... SET booking_id; COMMIT makes it atomic (all or nothing).
 *  5. Payment is simulated before COMMIT; on failure we ROLLBACK, releasing the tickets.
 */
export async function createBooking(req: BookingRequest): Promise<BookingResult> {
  // Merge duplicate tiers and order deterministically (deadlock avoidance).
  const merged = new Map<TierCode, number>();
  for (const i of req.items) merged.set(i.tier, (merged.get(i.tier) ?? 0) + i.quantity);
  const items = [...merged.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([tier, quantity]) => ({ tier, quantity }));

  const totalCents = items.reduce((sum, i) => sum + i.quantity * TIERS.find((t) => t.code === i.tier)!.priceCents, 0);

  return withTransaction(async (db) => {
    const ins = await db.query<{ id: string }>(
      `INSERT INTO bookings (user_id, idempotency_key, total_cents) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, idempotency_key) DO NOTHING RETURNING id`,
      [req.userId, req.idempotencyKey, totalCents],
    );

    if (ins.rowCount === 0) {
      // Replay of an earlier request: return the stored result instead of booking again.
      const prev = await db.query<{ id: string; total_cents: number }>(
        `SELECT id, total_cents FROM bookings WHERE user_id=$1 AND idempotency_key=$2`,
        [req.userId, req.idempotencyKey],
      );
      const counts = await db.query<{ tier: TierCode; quantity: number }>(
        `SELECT tier, COUNT(*)::int AS quantity FROM tickets WHERE booking_id=$1 GROUP BY tier`,
        [prev.rows[0].id],
      );
      return { bookingId: prev.rows[0].id, totalCents: prev.rows[0].total_cents, items: counts.rows, replayed: true };
    }
    const bookingId = ins.rows[0].id;

    for (const { tier, quantity } of items) {
      const picked = await db.query<{ id: string }>(
        `SELECT id FROM tickets WHERE tier=$1 AND booking_id IS NULL
         ORDER BY id LIMIT $2 FOR UPDATE SKIP LOCKED`,
        [tier, quantity],
      );
      if (picked.rowCount! < quantity) {
        throw new HttpError(409, "INSUFFICIENT_INVENTORY", `Not enough ${tier} tickets available`);
      }
      await db.query(`UPDATE tickets SET booking_id=$1 WHERE id = ANY($2::bigint[])`, [bookingId, picked.rows.map((r) => r.id)]);
    }

    if (!(await simulatePayment(totalCents))) {
      throw new HttpError(402, "PAYMENT_FAILED", "Payment failed, you have not been charged");
    }
    return { bookingId, totalCents, items, replayed: false };
  });
}
