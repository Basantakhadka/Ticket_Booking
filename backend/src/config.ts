import "dotenv/config";

export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5434/postgres",
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  // Simulated payment: probability that a payment attempt fails (0..1).
  paymentFailureRate: Number(process.env.PAYMENT_FAILURE_RATE ?? 0.1),
};
