import { Router } from "express";
import { z } from "zod";
import { TIER_CODES } from "../../domain/tiers.js";
import { HttpError } from "../../middleware/errors.js";
import { createBooking, getBooking } from "./booking.service.js";

export const bookingRouter = Router();

const customer = z.object({
  name: z.string().trim().min(2, "Name is required").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s\-()]{7,20}$/, "Enter a valid phone number")
    .transform((v) => v.replace(/[\s\-()]/g, ""))
    .refine((v) => /^\+?\d{7,15}$/.test(v), "Enter a valid phone number"),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Select a country"),
});

const body = z.object({
  customer,
  items: z
    .array(z.object({ tier: z.enum(TIER_CODES), quantity: z.number().int().min(1).max(10) }))
    .min(1),
});

// POST /api/bookings (needs an Idempotency-Key header)
bookingRouter.post("/bookings", async (req, res, next) => {
  try {
    const key = req.header("idempotency-key");
    if (!key)
      throw new HttpError(400, "IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key header is required");
    const { items, customer } = body.parse(req.body);
    const result = await createBooking({
      userId: res.locals.userId,
      idempotencyKey: key,
      items,
      customer,
    });
    res.status(result.replayed ? 200 : 201).json(result);
  } catch (e) {
    next(e);
  }
});

// GET /api/bookings/:id
bookingRouter.get("/bookings/:id", async (req, res, next) => {
  try {
    const id = z.string().uuid("Invalid booking id").parse(req.params.id);
    res.json(await getBooking(id));
  } catch (e) {
    next(e);
  }
});
