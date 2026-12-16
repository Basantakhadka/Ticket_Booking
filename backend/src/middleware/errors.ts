import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    console.warn(`[error] ${err.status} ${err.code}: ${err.message}`);
    return res.status(err.status).json({ error: { code: err.code, message: err.message } });
  }
  if (err instanceof ZodError) {
    const message = err.issues.map((i) => i.message).join("; ");
    console.warn(`[error] 400 VALIDATION: ${message}`);
    return res.status(400).json({ error: { code: "VALIDATION", message } });
  }
  console.error("[error] 500", err);
  res.status(500).json({ error: { code: "INTERNAL", message: "Internal server error" } });
};
