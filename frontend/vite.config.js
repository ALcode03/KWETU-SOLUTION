import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig(({ mode }) => {
  // Read env from repo root .env as well as frontend/.env (OS-independent path).
  const env = loadEnv(mode, repoRoot, "");
  const backendTarget = env.BACKEND_URL || `http://127.0.0.1:${env.PORT || 5000}`;

  return {
    plugins: [react()],
    server: {
      host: true,
      port: Number(env.VITE_PORT || 5173),
      proxy: {
        "/api": backendTarget,
        "/uploads": backendTarget,
      },
    },
    preview: {
      host: true,
      port: Number(env.VITE_PORT || 4173),
      proxy: {
        "/api": backendTarget,
        "/uploads": backendTarget,
      },
    },
  };
});
