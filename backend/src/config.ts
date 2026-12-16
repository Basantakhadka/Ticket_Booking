import "dotenv/config";

export const config = {
  port: Number(process.env.PORT ?? 4000),
  db: {
    host: process.env.DB_HOST ?? "localhost",
    port: Number(process.env.DB_PORT ?? 5434),
    database: process.env.DB_NAME ?? "ticket_booking",
    user: process.env.DB_USER ?? "getpay_uat_user",
    password: process.env.DB_PASSWORD,
  },
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  paymentFailureRate: Number(process.env.PAYMENT_FAILURE_RATE ?? 0.1),
};
