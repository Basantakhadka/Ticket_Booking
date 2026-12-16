import type { TierCode, TierInfo } from "../api/client";
import { usd } from "../format";

interface Props {
  tiers: TierInfo[];
  quantities: Record<string, number>;
  onChange: (tier: TierCode, qty: number) => void;
}

export function TicketList({ tiers, quantities, onChange }: Props) {
  return (
    <ul className="tiers">
      {tiers.map((t) => (
        <li key={t.code} className="tier">
          <div>
            <strong>{t.name}</strong> <span className="muted">{usd(t.priceCents)}</span>
            <div className={t.available === 0 ? "sold-out" : "muted"}>
              {t.available === 0 ? "Sold out" : `${t.available} available`}
            </div>
          </div>
          <input
            type="number" min={0} max={Math.min(10, t.available)} disabled={t.available === 0}
            value={quantities[t.code] ?? 0} aria-label={`${t.name} quantity`}
            onChange={(e) => onChange(t.code, Math.max(0, Number(e.target.value) || 0))}
          />
        </li>
      ))}
    </ul>
  );
}
