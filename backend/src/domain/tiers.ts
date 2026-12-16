export type TierCode = "VIP" | "FRONT_ROW" | "GA";

export interface Tier { code: TierCode; name: string; priceCents: number }

// Prices in integer cents (USD) to avoid floating point errors.
export const TIERS: Tier[] = [
  { code: "VIP", name: "VIP", priceCents: 10000 },
  { code: "FRONT_ROW", name: "Front Row", priceCents: 5000 },
  { code: "GA", name: "General Admission", priceCents: 1000 },
];

export const TIER_CODES = TIERS.map((t) => t.code) as [TierCode, ...TierCode[]];
