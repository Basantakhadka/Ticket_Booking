// Single currency display: USD. Intl handles locale-appropriate formatting for global users.
export const usd = (cents: number) =>
  new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(cents / 100);
