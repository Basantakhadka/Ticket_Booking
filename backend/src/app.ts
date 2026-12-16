import express from "express";
import cors from "cors";
import { config } from "./config.js";
import { requestLog } from "./middleware/requestLog.js";
import { mockUser } from "./middleware/mockUser.js";
import { errorHandler } from "./middleware/errors.js";
import { catalogRouter } from "./modules/catalog/catalog.routes.js";
import { bookingRouter } from "./modules/booking/booking.routes.js";

export function createApp() {
  const app = express();
  app.use(cors({ origin: config.corsOrigin }));
  app.use(requestLog);
  app.use(express.json());
  app.use(mockUser);
  app.get("/health", (_req, res) => res.json({ ok: true }));
  app.use("/api", catalogRouter, bookingRouter);
  app.use(errorHandler);
  return app;
}
