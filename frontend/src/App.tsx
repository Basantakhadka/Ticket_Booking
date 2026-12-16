import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, createBooking, getTickets, type BookingResult, type TierCode, type TierInfo } from "./api/client";
import { TicketList } from "./components/TicketList";
import { usd } from "./format";

export function App() {
  const [tiers, setTiers] = useState<TierInfo[]>([]);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<BookingResult | null>(null);
  // One key per booking attempt; reused on retry so a double-click/network retry can't double-book.
  const idemKey = useRef(crypto.randomUUID());

  const refresh = useCallback(() => getTickets().then((r) => setTiers(r.tiers)).catch(() => setError("Could not load tickets")), []);
  useEffect(() => { refresh(); const id = setInterval(refresh, 5000); return () => clearInterval(id); }, [refresh]);

  const items = useMemo(
    () => Object.entries(qty).filter(([, n]) => n > 0).map(([tier, quantity]) => ({ tier: tier as TierCode, quantity })),
    [qty],
  );
  const total = items.reduce((s, i) => s + i.quantity * (tiers.find((t) => t.code === i.tier)?.priceCents ?? 0), 0);

  async function book() {
    setBusy(true); setError(null);
    try {
      setReceipt(await createBooking(items, idemKey.current));
      idemKey.current = crypto.randomUUID(); // success: next purchase gets a fresh key
      setQty({});
    } catch (e) {
      // Payment failure / sold out are definitive outcomes: a new attempt needs a new key.
      if (e instanceof ApiError && e.status < 500) idemKey.current = crypto.randomUUID();
      setError(e instanceof Error ? e.message : "Booking failed");
    } finally { setBusy(false); refresh(); }
  }

  return (
    <main>
      <h1>Concert Tickets</h1>
      <TicketList tiers={tiers} quantities={qty} onChange={(t, n) => setQty((q) => ({ ...q, [t]: n }))} />
      <p className="total">Total: <strong>{usd(total)}</strong></p>
      <button disabled={busy || items.length === 0} onClick={book}>{busy ? "Booking…" : "Book tickets"}</button>
      {error && <p className="error" role="alert">{error}</p>}
      {receipt && (
        <p className="success" role="status">
          Booked! Confirmation {receipt.bookingId.slice(0, 8)} · {usd(receipt.totalCents)}
        </p>
      )}
    </main>
  );
}
