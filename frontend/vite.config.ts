import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// the proxy follows PORT from backend/.env, so the two can't get out of sync
export default defineConfig(({ mode }) => {
  const backendPort = loadEnv(mode, "../backend", "").PORT ?? "4000";
  return {
    plugins: [react()],
    server: { port: 5173, proxy: { "/api": `http://localhost:${backendPort}` } },
  };
});
