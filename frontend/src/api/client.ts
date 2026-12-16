export type TierCode = "VIP" | "FRONT_ROW" | "GA";
export interface TierInfo { code: TierCode; name: string; priceCents: number; available: number }
export interface BookingResult { bookingId: string; totalCents: number; items: { tier: TierCode; quantity: number }[]; replayed: boolean }

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error?.code ?? "UNKNOWN", data?.error?.message ?? "Request failed");
  return data as T;
}

export const getTickets = () => request<{ currency: string; tiers: TierInfo[] }>("/tickets");

/** idempotencyKey must stay the same across retries of the same user action. */
export const createBooking = (items: { tier: TierCode; quantity: number }[], idempotencyKey: string) =>
  request<BookingResult>("/bookings", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({ items }),
  });
