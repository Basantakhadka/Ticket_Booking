import { Router } from "express";
import { pool } from "../../db/pool.js";
import { TIERS } from "../../domain/tiers.js";

export const catalogRouter = Router();

// GET /api/tickets: price, total, booked and available count for every tier
catalogRouter.get("/tickets", async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT t.code, t.name, t.price_cents AS "priceCents",
              COUNT(k.id)::int AS total,
              COUNT(k.id) FILTER (WHERE k.booking_id IS NOT NULL)::int AS booked,
              COUNT(k.id) FILTER (WHERE k.booking_id IS NULL)::int AS available
       FROM tiers t LEFT JOIN tickets k ON k.tier = t.code
       GROUP BY t.code ORDER BY t.price_cents DESC`,
    );
    const description = new Map(TIERS.map((t) => [t.code, t.description]));
    const sum = (k: "total" | "booked" | "available") => rows.reduce((n, r) => n + r[k], 0);
    res.json({
      currency: "USD",
      summary: { total: sum("total"), booked: sum("booked"), available: sum("available") },
      tiers: rows.map((r) => ({ ...r, description: description.get(r.code) ?? "" })),
    });
  } catch (e) {
    next(e);
  }
});
