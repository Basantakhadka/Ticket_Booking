import { Router } from "express";
import { pool } from "../../db/pool.js";

export const catalogRouter = Router();

// GET /api/tickets -> tiers with price and remaining quantity.
// Read-only and tolerant of slightly stale data: safe to cache briefly / serve from a read replica.
// The booking transaction, not this endpoint, is the source of truth.
catalogRouter.get("/tickets", async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT t.code, t.name, t.price_cents AS "priceCents",
              COUNT(k.id) FILTER (WHERE k.booking_id IS NULL)::int AS available
       FROM tiers t LEFT JOIN tickets k ON k.tier = t.code
       GROUP BY t.code ORDER BY t.price_cents DESC`,
    );
    res.json({ currency: "USD", tiers: rows });
  } catch (e) { next(e); }
});
