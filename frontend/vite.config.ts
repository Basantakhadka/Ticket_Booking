import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev proxy so the browser talks to /api on the same origin (no CORS in dev).
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { "/api": "http://localhost:4000" } },
});
