import { pool, withTransaction } from "../../db/pool.js";
import { HttpError } from "../../middleware/errors.js";
import { TIERS, type TierCode } from "../../domain/tiers.js";

export interface BookingRequest {
  userId: string;
  idempotencyKey: string;
  items: { tier: TierCode; quantity: number }[];
  customer: { name: string; email: string; phone: string; country: string };
}

export interface BookingResult {
  bookingId: string;
  totalCents: number;
  items: { tier: TierCode; quantity: number }[];
  replayed: boolean;
}

// Thrown inside a transaction when SKIP LOCKED found too few free tickets only because other
// in-flight transactions currently hold them. They may still roll back, so this is retryable.
class ContentionError extends Error {}

const MAX_ATTEMPTS = 4;

// Public entry point. Retries the transaction a few times (with jittered backoff) when a
// shortage is only caused by lock contention, so users don't see a false "sold out".
// Safe to retry: each attempt is a fresh transaction and the idempotency key still applies.
export async function createBooking(req: BookingRequest): Promise<BookingResult> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await attemptBooking(req);
    } catch (err) {
      if (!(err instanceof ContentionError)) throw err;
      if (attempt >= MAX_ATTEMPTS) {
        // Still contended after retries: tell the client to retry shortly instead of "sold out".
        throw new HttpError(503, "BUSY_RETRY", "High demand right now, please try again");
      }
      await new Promise((r) => setTimeout(r, 20 * attempt + Math.random() * 30));
    }
  }
}

// Books everything in one transaction. Tickets are locked with FOR UPDATE SKIP LOCKED so two
// people can never get the same ticket, and any failure rolls the whole booking back.
async function attemptBooking(req: BookingRequest): Promise<BookingResult> {
  // merge repeated tiers and sort them so concurrent bookings lock in the same order
  const merged = new Map<TierCode, number>();
  for (const i of req.items) merged.set(i.tier, (merged.get(i.tier) ?? 0) + i.quantity);
  const items = [...merged.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([tier, quantity]) => ({ tier, quantity }));

  const totalCents = items.reduce(
    (sum, i) => sum + i.quantity * TIERS.find((t) => t.code === i.tier)!.priceCents,
    0,
  );

  return withTransaction(async (db) => {
    // Idempotency guard: the UNIQUE (user_id, idempotency_key) constraint is enforced by the
    // database, so even two simultaneous retries of the same request can only create one
    // booking; the loser sees ON CONFLICT DO NOTHING (0 rows) and returns the original.
    const ins = await db.query<{ id: string }>(
      `INSERT INTO bookings (user_id, idempotency_key, total_cents, customer_name, email, phone, country)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (user_id, idempotency_key) DO NOTHING RETURNING id`,
      [
        req.userId,
        req.idempotencyKey,
        totalCents,
        req.customer.name,
        req.customer.email,
        req.customer.phone,
        req.customer.country,
      ],
    );

    if (ins.rowCount === 0) {
      // same idempotency key as before, return the earlier booking
      const prev = await db.query<{ id: string; total_cents: number }>(
        `SELECT id, total_cents FROM bookings WHERE user_id=$1 AND idempotency_key=$2`,
        [req.userId, req.idempotencyKey],
      );
      const counts = await db.query<{ tier: TierCode; quantity: number }>(
        `SELECT tier, COUNT(*)::int AS quantity FROM tickets WHERE booking_id=$1 GROUP BY tier`,
        [prev.rows[0].id],
      );
      console.log(`[booking] replay of ${prev.rows[0].id} (idempotency key reused)`);
      return {
        bookingId: prev.rows[0].id,
        totalCents: prev.rows[0].total_cents,
        items: counts.rows,
        replayed: true,
      };
    }
    const bookingId = ins.rows[0].id;

    for (const { tier, quantity } of items) {
      // ---- DOUBLE-BOOKING PREVENTION (the critical section) ----
      // Race: two requests both want the last ticket. A naive "SELECT free; then UPDATE" lets
      // both read it as free and both claim it (check-then-act).
      // Fix: the SELECT itself takes a row lock (FOR UPDATE). The first transaction to lock
      // ticket #N owns it until COMMIT/ROLLBACK. SKIP LOCKED makes every other transaction
      // pass over locked rows instead of waiting, so no two transactions ever hold the same
      // row, and they spread across different free tickets without queueing.
      // ORDER BY id gives a stable pick order; tiers are processed in sorted order above, so
      // concurrent multi-tier orders acquire locks in the same sequence (no deadlocks).
      const picked = await db.query<{ id: string }>(
        `SELECT id FROM tickets WHERE tier=$1 AND booking_id IS NULL
         ORDER BY id LIMIT $2 FOR UPDATE SKIP LOCKED`,
        [tier, quantity],
      );
      if (picked.rowCount! < quantity) {
        // Too few unlocked rows. Is it really sold out, or are free tickets just locked by
        // other in-flight transactions? Plain (non-locking) count sees both kinds as free.
        const { rows } = await db.query<{ n: number }>(
          `SELECT COUNT(*)::int AS n FROM tickets WHERE tier=$1 AND booking_id IS NULL`,
          [tier],
        );
        if (rows[0].n >= quantity) throw new ContentionError(); // transient -> retry
        throw new HttpError(409, "INSUFFICIENT_INVENTORY", `Not enough ${tier} tickets available`);
      }
      // We hold the row locks, so this update cannot race. The `booking_id IS NULL` predicate
      // is defense in depth: if a ticket were ever already taken, the row count would fall
      // short and we abort (rolling back the whole booking) rather than overwrite it.
      const claimed = await db.query(
        `UPDATE tickets SET booking_id=$1 WHERE id = ANY($2::bigint[]) AND booking_id IS NULL`,
        [bookingId, picked.rows.map((r) => r.id)],
      );
      if (claimed.rowCount !== quantity) {
        throw new Error(`ticket claim mismatch for ${tier}: expected ${quantity}, got ${claimed.rowCount}`);
      }
    }

    console.log(
      `[booking] saved ${bookingId} ${req.customer.email} ${req.customer.country} ${items.map((i) => `${i.quantity}x${i.tier}`).join(",")} total=${totalCents}c`,
    );
    return { bookingId, totalCents, items, replayed: false };
  });
}

export interface BookingDetails {
  bookingId: string;
  createdAt: string;
  totalCents: number;
  customer: { name: string; email: string; phone: string; country: string };
  items: { tier: TierCode; name: string; quantity: number; priceCents: number }[];
}

export async function getBooking(id: string): Promise<BookingDetails> {
  const booking = await pool.query(
    `SELECT id, created_at, total_cents, customer_name, email, phone, country
     FROM bookings WHERE id = $1`,
    [id],
  );
  if (booking.rowCount === 0) throw new HttpError(404, "BOOKING_NOT_FOUND", "Booking not found");

  const items = await pool.query(
    `SELECT t.code AS tier, t.name, t.price_cents AS "priceCents", COUNT(*)::int AS quantity
     FROM tickets k JOIN tiers t ON t.code = k.tier
     WHERE k.booking_id = $1
     GROUP BY t.code ORDER BY t.price_cents DESC`,
    [id],
  );

  const b = booking.rows[0];
  return {
    bookingId: b.id,
    createdAt: b.created_at,
    totalCents: b.total_cents,
    customer: { name: b.customer_name, email: b.email, phone: b.phone, country: b.country },
    items: items.rows,
  };
}
