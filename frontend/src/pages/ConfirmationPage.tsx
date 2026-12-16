import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getBooking, type BookingDetails } from "../api/client";
import { downloadBookingPdf } from "../bookingPdf";
import { COUNTRIES } from "../countries";
import { usd } from "../format";

export function ConfirmationPage() {
  const { id } = useParams();
  const [booking, setBooking] = useState<BookingDetails | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getBooking(id!)
      .then(setBooking)
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load booking"));
  }, [id]);

  if (error) {
    return (
      <div className="page">
        <div className="card confirm">
          <h1>Booking not found</h1>
          <p className="error">{error}</p>
          <Link className="link-button" to="/">
            Back to concert tickets
          </Link>
        </div>
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="page">
        <p className="muted loading">Loading your booking…</p>
      </div>
    );
  }

  const country =
    COUNTRIES.find((c) => c.code === booking.customer.country)?.name ?? booking.customer.country;

  return (
    <div className="page">
      <div className="card confirm" role="status">
        <div className="check">✓</div>
        <h1>Booking successful!</h1>
        <p className="muted">Your tickets are confirmed, {booking.customer.name.split(" ")[0]}.</p>

        <dl>
          <dt>Confirmation</dt>
          <dd className="mono">{booking.bookingId.slice(0, 8).toUpperCase()}</dd>
          <dt>Name</dt>
          <dd>{booking.customer.name}</dd>
          <dt>Email</dt>
          <dd>{booking.customer.email}</dd>
          <dt>Phone</dt>
          <dd>{booking.customer.phone}</dd>
          <dt>Country</dt>
          <dd>{country}</dd>
          <dt>Tickets</dt>
          <dd>{booking.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</dd>
          <dt>Total paid</dt>
          <dd>
            <strong>{usd(booking.totalCents)}</strong>
          </dd>
        </dl>

        <button className="primary" onClick={() => downloadBookingPdf(booking)}>
          Download PDF
        </button>
        <Link className="link-button" to="/">
          Back to concert tickets
        </Link>
      </div>
    </div>
  );
}
