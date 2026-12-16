export type TierCode = "VIP" | "FRONT_ROW" | "GA";

export interface Tier {
  code: TierCode;
  name: string;
  priceCents: number;
  description: string;
}

// prices are in cents
export const TIERS: Tier[] = [
  {
    code: "VIP",
    name: "VIP",
    priceCents: 10000,
    description: "Premium seating, lounge access and meet & greet",
  },
  {
    code: "FRONT_ROW",
    name: "Front Row",
    priceCents: 5000,
    description: "Closest seats to the stage",
  },
  {
    code: "GA",
    name: "General Admission",
    priceCents: 1000,
    description: "Standing room, open floor access",
  },
];

export const TIER_CODES = TIERS.map((t) => t.code) as [TierCode, ...TierCode[]];
