import type { Page, Route } from "@playwright/test"

// Stateful PostgREST stand-in, so a spec can decide the order in which requests land and answer.
// Needs the dev server started with VITE_SUPABASE_URL = FAKE_URL (see playwright.config.ts).
export const FAKE_URL = "http://fake-supabase.test"

type Row = Record<string, unknown>
type Call = { method: string; table: string; body: Row; query: URLSearchParams }
type Step = { fail?: boolean } | void
type Gates = {
  // Runs before the request touches the tables. `fail` answers 500 without touching them.
  before?: (call: Call) => Promise<Step> | Step
  // Runs between touching the tables and answering.
  after?: (call: Call) => Promise<void> | void
}

const USER = "00000000-0000-0000-0000-000000000001"
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "*",
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export async function fakeSupabase(page: Page, seed: Record<string, Row[]>) {
  const stamp = { user_id: USER, deleted_at: null, created_at: "2026-01-01T00:00:00Z" }
  const db: Record<string, Row[]> = Object.fromEntries(
    Object.entries(seed).map(([table, rows]) => [table, rows.map((r) => ({ ...stamp, ...r }))]),
  )
  const gates: Gates = {}
  const rows = (table: string) => (db[table] ??= [])

  function touch({ method, table, body, query }: Call): Row[] {
    const id = query.get("id")?.replace(/^eq\./, "")
    const found = id ? rows(table).filter((r) => r.id === id) : rows(table)
    // Copies: a later write must not change an answer that was already read.
    if (method === "GET") return structuredClone(found.filter((r) => !r.deleted_at))
    if (method === "PATCH") return found.map((r) => Object.assign(r, body))
    const old =
      table === "habit_log" &&
      rows(table).find((r) => r.habit_id === body.habit_id && r.day === body.day)
    if (old) return [Object.assign(old, body)]
    const row = { id: crypto.randomUUID(), ...stamp, ...body }
    rows(table).push(row)
    return [row]
  }

  async function answer(route: Route) {
    const req = route.request()
    const url = new URL(req.url())
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS })
    const table = url.pathname.match(/^\/rest\/v1\/(\w+)$/)?.[1]
    if (!table) return route.fulfill({ status: 200, headers: CORS, json: {} })
    const body = (req.postDataJSON() ?? {}) as Row
    const call = { method: req.method(), table, body, query: url.searchParams }
    const step = await gates.before?.(call)
    if (step?.fail) return route.fulfill({ status: 500, headers: CORS, json: { message: "boom" } })
    const found = touch(call)
    await gates.after?.(call)
    const single = req.headers().accept?.includes("vnd.pgrst.object")
    return route.fulfill({ status: 200, headers: CORS, json: single ? found[0] : found })
  }

  await page.route(`${FAKE_URL}/**`, (route) => answer(route).catch(() => {}))
  await page.addInitScript((user) => {
    const session = {
      access_token: "x",
      refresh_token: "x",
      token_type: "bearer",
      expires_in: 360_000,
      expires_at: Math.floor(Date.now() / 1000) + 360_000,
      user: { id: user, email: "a@b.c", aud: "authenticated", app_metadata: {}, user_metadata: {} },
    }
    localStorage.setItem("sb-fake-supabase-auth-token", JSON.stringify(session))
  }, USER)

  return { gates, rows }
}
