import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const frontendRoot = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig(({ mode }) => {
  // Load BOTH repository-root .env and frontend/.env (frontend/.env takes precedence
  // for Vite-specific keys; values already exported in the shell always win in Vite).
  const rootEnv = loadEnv(mode, repoRoot, "");
  const localEnv = loadEnv(mode, frontendRoot, "");
  const env = { ...rootEnv, ...localEnv };

  // Vite dev/preview server proxy ONLY (server-side during `vite` / `vite preview`).
  // Production Docker builds do NOT use this — Nginx handles /api & /uploads via
  // BACKEND_INTERNAL_URL, and browser code defaults to relative /api (no localhost).
  const backendTarget = env.BACKEND_URL || `http://127.0.0.1:${env.PORT || 5000}`;
  const devPort = Number(env.VITE_PORT || 5173);
  const previewPort = Number(env.VITE_PREVIEW_PORT || 4173);

  const proxy = {
    "/api": backendTarget,
    "/uploads": backendTarget,
  };

  return {
    plugins: [react()],
    server: {
      host: true,
      port: devPort,
      proxy,
    },
    preview: {
      host: true,
      port: previewPort,
      proxy,
    },
  };
});
