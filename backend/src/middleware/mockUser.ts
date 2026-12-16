import type { RequestHandler } from "express";

// no login yet, so the user comes from the x-user-id header
export const mockUser: RequestHandler = (req, res, next) => {
  res.locals.userId = String(req.header("x-user-id") ?? "guest");
  next();
};
