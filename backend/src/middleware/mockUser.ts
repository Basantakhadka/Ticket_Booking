import type { RequestHandler } from "express";

// No auth required: identify the (mock) user by an X-User-Id header, default "guest".
export const mockUser: RequestHandler = (req, res, next) => {
  res.locals.userId = String(req.header("x-user-id") ?? "guest");
  next();
};
