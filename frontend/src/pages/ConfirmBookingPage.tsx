import { useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ApiError, createBooking, type Customer, type TierCode } from "../api/client";
import { COUNTRIES } from "../countries";
import { usd } from "../format";

export interface BookingDraft {
  items: { tier: TierCode; quantity: number }[];
  customer: Customer;
  lines: { name: string; quantity: number; subtotal: number }[];
  totalCents: number;
}

export function ConfirmBookingPage() {
  const navigate = useNavigate();
  const draft = useLocation().state as BookingDraft | null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // same key on every click, so a double click doesn't book twice
  const idemKey = useRef(crypto.randomUUID());

  // page was opened directly or refreshed, nothing to confirm
  if (!draft) return <Navigate to="/" replace />;

  const { customer, lines, totalCents } = draft;
  const country = COUNTRIES.find((c) => c.code === customer.country)?.name ?? customer.country;

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const result = await createBooking(draft!.items, customer, idemKey.current);
      navigate(`/booking/${result.bookingId}`, { replace: true });
    } catch (err) {
      // payment failed or sold out, so the next try needs a new key
      if (err instanceof ApiError && err.status < 500) idemKey.current = crypto.randomUUID();
      setError(err instanceof Error ? err.message : "Booking failed");
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="card confirm">
        <h1>Confirm your booking</h1>
        <p className="muted">Check the details below before you confirm.</p>

        <dl>
          <dt>Name</dt>
          <dd>{customer.name}</dd>
          <dt>Email</dt>
          <dd>{customer.email}</dd>
          <dt>Phone</dt>
          <dd>{customer.phone}</dd>
          <dt>Country</dt>
          <dd>{country}</dd>
          {lines.map((l) => (
            <div className="line" key={l.name}>
              <dt>
                {l.quantity} × {l.name}
              </dt>
              <dd>{usd(l.subtotal)}</dd>
            </div>
          ))}
          <dt>Total</dt>
          <dd>
            <strong>{usd(totalCents)}</strong>
          </dd>
        </dl>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" onClick={confirm} disabled={busy}>
          {busy ? "Processing…" : "Confirm booking"}
        </button>
        <Link className="link-button" to="/" state={draft} replace>
          Edit details
        </Link>
      </div>
    </div>
  );
}
