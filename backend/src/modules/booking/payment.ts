import { config } from "../../config.js";

/** Simulated payment gateway. Never calls a real provider. */
export async function simulatePayment(_amountCents: number): Promise<boolean> {
  await new Promise((r) => setTimeout(r, 50)); // pretend network latency
  return Math.random() >= config.paymentFailureRate;
}
