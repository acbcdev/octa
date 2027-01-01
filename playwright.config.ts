import { defineConfig, devices } from "@playwright/test"
import { FAKE_URL } from "./e2e/fake-supabase"

// Smoke local-only (ticket 06): fuera de CI y de pre-commit. Puerto propio para no tocar el dev
// server normal; localStorage es por origen, así que la sesión de :5173 queda intacta.
// The fake Supabase env lets sync-races.spec.ts run in account mode; the other specs ask for local mode.
export default defineConfig({
  testDir: "e2e",
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  use: { baseURL: "http://localhost:5198" },
  webServer: {
    command: "pnpm dev --port 5198 --strictPort",
    url: "http://localhost:5198",
    reuseExistingServer: false,
    env: { VITE_SUPABASE_URL: FAKE_URL, VITE_SUPABASE_PUBLISHABLE_KEY: "x" },
  },
})
