import express from "express";
import cors from "cors";
import { config } from "./config.js";
import { pool } from "./db/pool.js";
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
  // Liveness: the process is up. Load balancers use it to decide whether to restart an instance.
  app.get("/health", (_req, res) => res.json({ ok: true }));
  // Readiness: can this instance actually serve traffic (i.e. reach Postgres)?
  // Load balancers use it to stop routing to an instance whose database is unreachable.
  app.get("/ready", async (_req, res) => {
    try {
      await Promise.race([
        pool.query("SELECT 1"),
        new Promise((_, rej) => setTimeout(() => rej(new Error("db timeout")), 1000)),
      ]);
      res.json({ ok: true, db: "up" });
    } catch {
      res.status(503).json({ ok: false, db: "down" });
    }
  });
  app.use("/api", catalogRouter, bookingRouter);
  app.use(errorHandler);
  return app;
}
