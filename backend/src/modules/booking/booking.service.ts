import { pool, withTransaction } from "../../db/pool.js";
import { HttpError } from "../../middleware/errors.js";
import { TIERS, type TierCode } from "../../domain/tiers.js";
import { simulatePayment } from "./payment.js";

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

// Books everything in one transaction. Tickets are locked with FOR UPDATE SKIP LOCKED so two
// people can never get the same ticket, and a failed payment rolls the whole booking back.
export async function createBooking(req: BookingRequest): Promise<BookingResult> {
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
      const picked = await db.query<{ id: string }>(
        `SELECT id FROM tickets WHERE tier=$1 AND booking_id IS NULL
         ORDER BY id LIMIT $2 FOR UPDATE SKIP LOCKED`,
        [tier, quantity],
      );
      if (picked.rowCount! < quantity) {
        throw new HttpError(409, "INSUFFICIENT_INVENTORY", `Not enough ${tier} tickets available`);
      }
      await db.query(`UPDATE tickets SET booking_id=$1 WHERE id = ANY($2::bigint[])`, [
        bookingId,
        picked.rows.map((r) => r.id),
      ]);
    }

    if (!(await simulatePayment(totalCents))) {
      throw new HttpError(402, "PAYMENT_FAILED", "Payment failed, you have not been charged");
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
