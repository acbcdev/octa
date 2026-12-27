import { glob, rm } from "node:fs/promises"
import path from "node:path"
import { defineConfig } from "vitest/config"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { sentryVitePlugin } from "@sentry/vite-plugin"

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Lee SENTRY_ORG / SENTRY_PROJECT / SENTRY_AUTH_TOKEN del env (CI / Cloudflare) o de
    // `.env.sentry-build-plugin` (local, gitignored). Sin token no sube nada.
    sentryVitePlugin({
      telemetry: false,
      disable: !!process.env.SENTRY_UPLOAD_DISABLED,
    }),
    {
      name: "remove-deploy-sourcemaps",
      apply: "build",
      writeBundle: {
        order: "post",
        sequential: true,
        async handler({ dir }) {
          // Sentry ya terminó de subir los mapas. Nunca se publican con la app,
          // aunque el build no tenga credenciales para subirlos.
          if (!dir) return
          for await (const map of glob("**/*.map", { cwd: dir })) {
            await rm(path.join(dir, map))
          }
        },
      },
    },
  ],
  build: { sourcemap: "hidden" },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  test: {
    environment: "jsdom",
    globals: true,
    exclude: ["e2e/**", "node_modules/**", ".claude/**", "supabase/functions/**"],
    setupFiles: "./src/test/setup.ts",
    // Tests corren sin Supabase por defecto (hasSupabaseEnv = false) para que localStore
    // testee el branch "sin env". El .env real existe localmente pero no debe filtrarse a tests.
    env: {
      VITE_SUPABASE_URL: "",
      VITE_SUPABASE_PUBLISHABLE_KEY: "",
    },
  },
})
