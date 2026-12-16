import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  getTickets,
  type Customer,
  type Summary,
  type TierCode,
  type TierInfo,
} from "../api/client";
import { TicketList } from "../components/TicketList";
import { COUNTRIES } from "../countries";
import { usd } from "../format";
import type { BookingDraft } from "./ConfirmBookingPage";

const EMPTY: Customer = { name: "", email: "", phone: "", country: "" };

function validate(c: Customer): Partial<Record<keyof Customer, string>> {
  const e: Partial<Record<keyof Customer, string>> = {};
  if (c.name.trim().length < 2) e.name = "Enter your full name";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) e.email = "Enter a valid email address";
  if (!/^\+?\d{7,15}$/.test(c.phone.replace(/[\s\-()]/g, "")))
    e.phone = "Enter a valid phone number, e.g. +1 415 555 2671";
  if (!c.country) e.country = "Select your country";
  return e;
}

export function TicketsPage() {
  const navigate = useNavigate();
  // coming back from the confirm page keeps what was already filled in
  const draft = useLocation().state as BookingDraft | null;
  const [tiers, setTiers] = useState<TierInfo[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>(
    Object.fromEntries(draft?.items.map((i) => [i.tier, i.quantity]) ?? []),
  );
  const [customer, setCustomer] = useState<Customer>(draft?.customer ?? EMPTY);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    () =>
      getTickets()
        .then((r) => {
          setTiers(r.tiers);
          setSummary(r.summary);
          setLoaded(true);
          setError((e) => (e === "Could not load tickets" ? null : e));
        })
        .catch(() => setError("Could not load tickets")),
    [],
  );
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 5000);
    return () => clearInterval(id);
  }, [refresh]);

  const items = useMemo(
    () =>
      Object.entries(qty)
        .filter(([, n]) => n > 0)
        .map(([tier, quantity]) => ({ tier: tier as TierCode, quantity })),
    [qty],
  );
  const lines = items.map((i) => {
    const t = tiers.find((x) => x.code === i.tier);
    return {
      name: t?.name ?? i.tier,
      quantity: i.quantity,
      subtotal: i.quantity * (t?.priceCents ?? 0),
    };
  });
  const total = lines.reduce((s, l) => s + l.subtotal, 0);
  const count = items.reduce((s, i) => s + i.quantity, 0);
  const errors = validate(customer);
  const set = (k: keyof Customer) => (e: { target: { value: string } }) =>
    setCustomer((c) => ({ ...c, [k]: e.target.value }));

  function review(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (items.length === 0 || Object.keys(errors).length) return;
    const draft: BookingDraft = { items, customer, lines, totalCents: total };
    navigate("/confirm", { state: draft });
  }

  return (
    <div className="page">
      <header className="hero">
        <span className="eyebrow">Live in concert</span>
        <h1>Concert Tickets</h1>
        <p>Choose your seats and book in minutes. Open to guests from every country.</p>
      </header>

      {summary && (
        <div className="stats" aria-label="Ticket inventory">
          <div>
            <strong>{summary.total}</strong>
            <span>Total tickets</span>
          </div>
          <div>
            <strong className="ok-text">{summary.available}</strong>
            <span>Left</span>
          </div>
          <div>
            <strong>{summary.booked}</strong>
            <span>Booked</span>
          </div>
        </div>
      )}

      <form className="layout" onSubmit={review} noValidate>
        <section className="card">
          <h2>
            <span className="step">1</span> Choose tickets
          </h2>
          {!loaded && !error && <p className="muted">Loading tickets…</p>}
          <TicketList
            tiers={tiers}
            quantities={qty}
            onChange={(t, n) => setQty((q) => ({ ...q, [t]: n }))}
          />
          {touched && items.length === 0 && (
            <p className="field-error">Select at least one ticket.</p>
          )}

          <h2 className="spaced">
            <span className="step">2</span> Your details
          </h2>
          <div className="grid">
            <label className="full">
              Full name
              <input
                value={customer.name}
                onChange={set("name")}
                autoComplete="name"
                placeholder="Jane Doe"
                aria-invalid={touched && !!errors.name}
              />
              {touched && errors.name && <span className="field-error">{errors.name}</span>}
            </label>
            <label>
              Email
              <input
                type="email"
                value={customer.email}
                onChange={set("email")}
                autoComplete="email"
                placeholder="jane@example.com"
                aria-invalid={touched && !!errors.email}
              />
              {touched && errors.email && <span className="field-error">{errors.email}</span>}
            </label>
            <label>
              Phone
              <input
                type="tel"
                value={customer.phone}
                onChange={set("phone")}
                autoComplete="tel"
                placeholder="+1 415 555 2671"
                aria-invalid={touched && !!errors.phone}
              />
              {touched && errors.phone && <span className="field-error">{errors.phone}</span>}
            </label>
            <label className="full">
              Country
              <select
                value={customer.country}
                onChange={set("country")}
                autoComplete="country"
                aria-invalid={touched && !!errors.country}
              >
                <option value="">Select your country…</option>
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
              {touched && errors.country && <span className="field-error">{errors.country}</span>}
            </label>
          </div>
        </section>

        <aside className="card summary">
          <h2>Order summary</h2>
          {lines.length === 0 ? (
            <p className="muted">No tickets selected yet.</p>
          ) : (
            <ul>
              {lines.map((l) => (
                <li key={l.name}>
                  <span>
                    {l.quantity} × {l.name}
                  </span>
                  <span>{usd(l.subtotal)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="total">
            <span>Total</span>
            <strong>{usd(total)}</strong>
          </div>
          <button className="primary" type="submit" disabled={count === 0}>
            Continue
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <p className="fineprint">
            You can review everything before confirming. Max 10 tickets per tier.
          </p>
        </aside>
      </form>
    </div>
  );
}
