import { config } from "../../config.js";

// fake payment, fails randomly based on PAYMENT_FAILURE_RATE
export async function simulatePayment(_amountCents: number): Promise<boolean> {
  await new Promise((r) => setTimeout(r, 50));
  return Math.random() >= config.paymentFailureRate;
}
