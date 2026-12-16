import { Router } from "express";
import { z } from "zod";
import { TIER_CODES } from "../../domain/tiers.js";
import { HttpError } from "../../middleware/errors.js";
import { createBooking } from "./booking.service.js";

export const bookingRouter = Router();

const body = z.object({
  items: z.array(z.object({ tier: z.enum(TIER_CODES), quantity: z.number().int().min(1).max(10) })).min(1),
});

// POST /api/bookings   (header: Idempotency-Key required)
bookingRouter.post("/bookings", async (req, res, next) => {
  try {
    const key = req.header("idempotency-key");
    if (!key) throw new HttpError(400, "IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key header is required");
    const { items } = body.parse(req.body);
    const result = await createBooking({ userId: res.locals.userId, idempotencyKey: key, items });
    res.status(result.replayed ? 200 : 201).json(result);
  } catch (e) { next(e); }
});
