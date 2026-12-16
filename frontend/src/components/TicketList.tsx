import type { TierCode, TierInfo } from "../api/client";
import { usd } from "../format";

interface Props {
  tiers: TierInfo[];
  quantities: Record<string, number>;
  onChange: (tier: TierCode, qty: number) => void;
}

const MAX_PER_TIER = 10;

export function TicketList({ tiers, quantities, onChange }: Props) {
  return (
    <ul className="tiers">
      {tiers.map((t) => {
        const q = quantities[t.code] ?? 0;
        const max = Math.min(MAX_PER_TIER, t.available);
        const low = t.available > 0 && t.available <= 20;
        return (
          <li
            key={t.code}
            className={`tier tier-${t.code.toLowerCase()} ${q > 0 ? "selected" : ""}`}
          >
            <div className="tier-info">
              <h3>{t.name}</h3>
              <p className="muted">{t.description}</p>
              <span className={`badge ${t.available === 0 ? "out" : low ? "low" : "ok"}`}>
                {t.available === 0
                  ? "Sold out"
                  : low
                    ? `Only ${t.available} left`
                    : `${t.available} available`}
              </span>
              <div className="counts muted">
                {t.booked} booked · {t.available} left · {t.total} total
              </div>
              <div className="bar" aria-hidden>
                <i style={{ width: `${t.total ? (t.booked / t.total) * 100 : 0}%` }} />
              </div>
            </div>
            <div className="tier-buy">
              <div className="price">{usd(t.priceCents)}</div>
              <div className="stepper" role="group" aria-label={`${t.name} quantity`}>
                <button
                  type="button"
                  aria-label="Decrease"
                  disabled={q <= 0}
                  onClick={() => onChange(t.code, q - 1)}
                >
                  −
                </button>
                <output>{q}</output>
                <button
                  type="button"
                  aria-label="Increase"
                  disabled={q >= max}
                  onClick={() => onChange(t.code, q + 1)}
                >
                  +
                </button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
