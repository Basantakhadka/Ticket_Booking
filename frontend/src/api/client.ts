export type TierCode = "VIP" | "FRONT_ROW" | "GA";
export interface TierInfo {
  code: TierCode;
  name: string;
  description: string;
  priceCents: number;
  total: number;
  booked: number;
  available: number;
}
export interface Summary {
  total: number;
  booked: number;
  available: number;
}
export interface Customer {
  name: string;
  email: string;
  phone: string;
  country: string;
}
export interface BookingResult {
  bookingId: string;
  totalCents: number;
  items: { tier: TierCode; quantity: number }[];
  replayed: boolean;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new ApiError(
      res.status,
      data?.error?.code ?? "UNKNOWN",
      data?.error?.message ?? "Request failed",
    );
  return data as T;
}

export const getTickets = () =>
  request<{ currency: string; summary: Summary; tiers: TierInfo[] }>("/tickets");

// reuse the same idempotencyKey when retrying the same booking
export const createBooking = (
  items: { tier: TierCode; quantity: number }[],
  customer: Customer,
  idempotencyKey: string,
) =>
  request<BookingResult>("/bookings", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({ items, customer }),
  });

export interface BookingDetails {
  bookingId: string;
  createdAt: string;
  totalCents: number;
  customer: Customer;
  items: { tier: TierCode; name: string; quantity: number; priceCents: number }[];
}

export const getBooking = (id: string) => request<BookingDetails>(`/bookings/${id}`);
