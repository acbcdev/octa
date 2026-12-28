import assert from "node:assert/strict"
import type { Op } from "@/core/agent/tool"
import { EMPTY_SNAPSHOT } from "@/core/store/types"
import { createMcpHandler, type McpHandlerDeps } from "./handler.ts"
import { validateToolArgs } from "./validation.ts"

Deno.test("validateToolArgs: rejects invalid day formats and impossible calendar dates", () => {
  for (const bad of ["2026-13-45", "2026-02-30", "2026-2-5", "hoy", "", "   ", 20260101, null]) {
    assert.throws(
      () => validateToolArgs("log_habit_day", { habit_id: "h1", amount: 1, day: bad }),
      /day/i,
      `expected rejection for day=${JSON.stringify(bad)}`,
    )
  }
  const ok = validateToolArgs("log_habit_day", { habit_id: "h1", amount: 2, day: "2026-02-28" })
  assert.equal(ok.day, "2026-02-28")
})

Deno.test("validateToolArgs: rejects NaN, Infinity, negative and non-numeric amount", () => {
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, "5", null, true]) {
    assert.throws(
      () => validateToolArgs("log_habit_day", { habit_id: "h1", amount: bad }),
      /amount/i,
      `expected rejection for amount=${String(bad)}`,
    )
  }
  assert.equal(validateToolArgs("log_habit_day", { habit_id: "h1", amount: 0 }).amount, 0)
  assert.equal(validateToolArgs("log_habit_day", { habit_id: "h1", amount: 3.5 }).amount, 3.5)
})

Deno.test("validateToolArgs: rejects empty/whitespace strings on required and optional id/title/name fields", () => {
  for (const bad of ["", "   ", 123, null]) {
    assert.throws(() => validateToolArgs("read_note", { id: bad }), /id/i)
    assert.throws(() => validateToolArgs("find_notes", { notebook_id: bad }), /notebook_id/i)
    assert.throws(() => validateToolArgs("log_habit_day", { habit_id: bad, amount: 1 }), /habit_id/i)
    assert.throws(() => validateToolArgs("create", { entity: "note", title: bad }), /title/i)
    assert.throws(() => validateToolArgs("create", { entity: "notebook", name: bad }), /name/i)
    assert.throws(() => validateToolArgs("create", { entity: "habit", name: bad }), /name/i)
    assert.throws(() => validateToolArgs("update", { entity: "note", id: bad, title: "ok" }), /id/i)
    assert.throws(() => validateToolArgs("update", { entity: "note", id: "n1", title: bad }), /title/i)
    assert.throws(() => validateToolArgs("update", { entity: "notebook", id: "nb1", name: bad }), /name/i)
    assert.throws(() => validateToolArgs("update", { entity: "habit", id: "h1", name: bad }), /name/i)
  }
})

Deno.test("validateToolArgs: find_notes allows omitted or empty/whitespace query (list mode) and rejects non-string query", () => {
  // Contract from ticket 01 & notes.tools.ts: omitted or blank query switches find_notes to list mode.
  assert.deepEqual(validateToolArgs("find_notes", {}), {})
  assert.equal(validateToolArgs("find_notes", { query: "" }).query, "")
  assert.equal(validateToolArgs("find_notes", { query: "   " }).query, "   ")
  assert.equal(validateToolArgs("find_notes", { query: "react" }).query, "react")

  for (const bad of [123, null, true, [], {}]) {
    assert.throws(() => validateToolArgs("find_notes", { query: bad }), /query/i)
  }
})

Deno.test("validateToolArgs: rejects invalid limit and offset values", () => {
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, 0, -1, 1.5, "10", null]) {
    assert.throws(() => validateToolArgs("find_notes", { limit: bad }), /limit/i)
  }
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -1, 1.5, "0", null]) {
    assert.throws(() => validateToolArgs("find_notes", { offset: bad }), /offset/i)
  }
  assert.equal(validateToolArgs("find_notes", { limit: 10, offset: 0 }).limit, 10)
})

Deno.test("validateToolArgs: validates enums from domain tool schemas", () => {
  assert.throws(() => validateToolArgs("create", { entity: "notebook", name: "N", status: "archived" }), /status/i)
  assert.throws(() => validateToolArgs("create", { entity: "habit", name: "H", kind: "neutral" }), /kind/i)
  assert.throws(() => validateToolArgs("create", { entity: "habit", name: "H", metric: "pages" }), /metric/i)
  assert.throws(() => validateToolArgs("create", { entity: "habit", name: "H", period: "year" }), /period/i)
  assert.throws(() => validateToolArgs("update", { entity: "habit", id: "h1", period: "decade" }), /period/i)

  const nb = validateToolArgs("create", { entity: "notebook", name: "N", status: "active" })
  assert.equal(nb.status, "active")
  const h = validateToolArgs("create", {
    entity: "habit",
    name: "Leer",
    kind: "good",
    metric: "count",
    target: 20,
    period: "day",
  })
  assert.equal(h.period, "day")
})

Deno.test("validateToolArgs: enforces entity, allowed keys, required keys and target number", () => {
  assert.throws(() => validateToolArgs("create", { entity: "folder", name: "X" }), /entity/i)
  assert.throws(() => validateToolArgs("create", {}), /entity/i)
  assert.throws(() => validateToolArgs("create", { entity: "note", title: "T", status: "active" }), /status/i)
  assert.throws(() => validateToolArgs("create", { entity: "note" }), /title/i)
  assert.throws(() => validateToolArgs("update", { entity: "note" }), /id/i)
  assert.throws(() => validateToolArgs("get_overview", { extra: true }), /extra/i)
  assert.throws(() => validateToolArgs("create", { entity: "habit", name: "H", target: -2 }), /target/i)
  assert.throws(() => validateToolArgs("create", { entity: "habit", name: "H", target: Number.NaN }), /target/i)
  assert.throws(() => validateToolArgs("create", { entity: "habit", name: "H", target: "5" }), /target/i)
  assert.throws(() => validateToolArgs("create", { entity: "note", title: "T", content: 123 }), /content/i)
  assert.throws(() => validateToolArgs("read_note", null), /objeto/i)
  assert.throws(() => validateToolArgs("read_note", []), /objeto/i)
})

const SUPABASE_URL = "https://proj.supabase.co"
const RESOURCE_URL = `${SUPABASE_URL}/functions/v1/mcp`
const METADATA_URL = `${RESOURCE_URL}/.well-known/oauth-protected-resource`

function makeHandler(overrides: Partial<McpHandlerDeps> = {}) {
  return createMcpHandler({
    supabaseUrl: SUPABASE_URL,
    resourceUrl: RESOURCE_URL,
    verifyToken: async (token) => (token === "valid-jwt" ? { userId: "user-1" } : null),
    openSession: () => ({
      view: {
        snapshot: async () => EMPTY_SNAPSHOT,
        note: async () => {
          throw new Error("unexpected note read")
        },
        pending: () => new Set<string>(),
      },
      applyOp: async (_op: Op) => {},
    }),
    ...overrides,
  })
}

Deno.test("handler: OPTIONS preflight returns 204 with CORS headers", async () => {
  const handle = makeHandler()
  const res = await handle(new Request(RESOURCE_URL, { method: "OPTIONS" }))
  assert.equal(res.status, 204)
  assert.equal(res.headers.get("access-control-allow-origin"), "*")
  assert.match(res.headers.get("access-control-allow-headers") ?? "", /authorization/i)
  assert.match(res.headers.get("access-control-expose-headers") ?? "", /www-authenticate/i)
})

Deno.test("handler: GET /.well-known/oauth-protected-resource returns RFC 9728 metadata", async () => {
  const handle = makeHandler()
  for (const path of [
    "/.well-known/oauth-protected-resource",
    "/mcp/.well-known/oauth-protected-resource",
    "/functions/v1/mcp/.well-known/oauth-protected-resource",
  ]) {
    const res = await handle(new Request(`${SUPABASE_URL}${path}`, { method: "GET" }))
    assert.equal(res.status, 200, `path=${path}`)
    assert.match(res.headers.get("content-type") ?? "", /application\/json/i)
    assert.equal(res.headers.get("access-control-allow-origin"), "*")
    assert.deepEqual(await res.json(), {
      resource: RESOURCE_URL,
      authorization_servers: [`${SUPABASE_URL}/auth/v1`],
      bearer_methods_supported: ["header"],
    })
  }
})

Deno.test("handler: missing, malformed or invalid Bearer token returns 401 with WWW-Authenticate resource_metadata", async () => {
  let sessionOpened = false
  const handle = makeHandler({
    openSession: () => {
      sessionOpened = true
      throw new Error("must not open session")
    },
  })

  for (const authHeader of [null, "Basic abc", "Bearer", "Bearer   ", "Bearer bad-jwt"]) {
    const headers: Record<string, string> = { "content-type": "application/json" }
    if (authHeader !== null) headers.authorization = authHeader
    const res = await handle(
      new Request(RESOURCE_URL, {
        method: "POST",
        headers,
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
    )
    assert.equal(res.status, 401, `authHeader=${String(authHeader)}`)
    const wwwAuth = res.headers.get("www-authenticate") ?? ""
    assert.match(wwwAuth, /^Bearer /i)
    assert.ok(wwwAuth.includes(`resource_metadata="${METADATA_URL}"`), `got: ${wwwAuth}`)
    assert.equal(res.headers.get("access-control-allow-origin"), "*")
  }
  assert.equal(sessionOpened, false)
})

async function rpc(
  handle: (req: Request) => Promise<Response>,
  method: string,
  params: Record<string, unknown> = {},
  id = 1,
) {
  const res = await handle(
    new Request(RESOURCE_URL, {
      method: "POST",
      headers: {
        authorization: "Bearer valid-jwt",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    }),
  )
  assert.equal(res.status, 200, `status=${res.status}`)
  assert.equal(res.headers.get("access-control-allow-origin"), "*")
  return await res.json()
}

Deno.test("mcp: initialize returns instructions requiring confirmation before writes and read_note before note update", async () => {
  const handle = makeHandler()
  const body = await rpc(handle, "initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "test-client", version: "1.0.0" },
  })
  const instructions: string = body.result?.instructions ?? ""
  assert.match(instructions, /confirmaci/i)
  assert.match(instructions, /create/)
  assert.match(instructions, /update/)
  assert.match(instructions, /delete/)
  assert.match(instructions, /log_habit_day/)
  assert.match(instructions, /read_note/)
})

Deno.test("mcp: tools/list returns the exact 8 agentTools with annotations and write confirmation notices", async () => {
  const handle = makeHandler()
  const body = await rpc(handle, "tools/list")
  const tools = body.result?.tools as Array<{
    name: string
    description: string
    annotations: { readOnlyHint: boolean; destructiveHint: boolean }
  }>
  assert.deepEqual(
    tools.map((t) => t.name),
    ["get_overview", "find_notes", "read_note", "get_habits", "log_habit_day", "create", "update", "delete"],
  )

  const byName = new Map(tools.map((t) => [t.name, t]))
  for (const readName of ["get_overview", "find_notes", "read_note", "get_habits"]) {
    assert.equal(byName.get(readName)?.annotations.readOnlyHint, true, readName)
    assert.equal(byName.get(readName)?.annotations.destructiveHint, false, readName)
  }
  assert.equal(byName.get("create")?.annotations.readOnlyHint, false)
  assert.equal(byName.get("create")?.annotations.destructiveHint, false)
  assert.equal(byName.get("log_habit_day")?.annotations.readOnlyHint, false)
  assert.equal(byName.get("log_habit_day")?.annotations.destructiveHint, false)
  assert.equal(byName.get("update")?.annotations.readOnlyHint, false)
  assert.equal(byName.get("update")?.annotations.destructiveHint, true)

  assert.equal(byName.get("delete")?.annotations.readOnlyHint, false)
  assert.equal(byName.get("delete")?.annotations.destructiveHint, true)

  for (const writeName of ["create", "update", "delete", "log_habit_day"]) {
    assert.match(byName.get(writeName)?.description ?? "", /confirmaci/i, writeName)
  }
  assert.match(byName.get("update")?.description ?? "", /read_note/)
  for (const name of ["create", "update", "delete"]) {
    assert.match(byName.get(name)?.description ?? "", /al instante/, name)
  }
})

Deno.test("mcp: tools/call rejects invalid arguments before touching view or applyOp", async () => {
  let dbCalls = 0
  const handle = makeHandler({
    openSession: () => ({
      view: {
        snapshot: async () => {
          dbCalls++
          return EMPTY_SNAPSHOT
        },
        note: async () => {
          dbCalls++
          throw new Error("must not read note")
        },
        pending: () => new Set<string>(),
      },
      applyOp: async () => {
        dbCalls++
      },
    }),
  })

  const badCalls: Array<{ name: string; arguments: Record<string, unknown> }> = [
    { name: "log_habit_day", arguments: { habit_id: "h1", amount: 1, day: "2026-13-45" } },
    { name: "log_habit_day", arguments: { habit_id: "h1", amount: 1, day: "hoy" } },
    { name: "log_habit_day", arguments: { habit_id: "h1", amount: -1 } },
    { name: "log_habit_day", arguments: { habit_id: "h1", amount: "5" } },
    { name: "read_note", arguments: { id: "   " } },
    { name: "create", arguments: { entity: "notebook", name: "N", status: "invalid" } },
    { name: "create", arguments: { entity: "habit", name: "H", period: "decade" } },
    { name: "find_notes", arguments: { query: 42 } },
    { name: "delete", arguments: { entity: "note" } },
    { name: "delete", arguments: { entity: "note", id: " " } },
    { name: "delete", arguments: { entity: "skill", id: "s1" } },
    { name: "delete", arguments: { entity: "note", id: "n1", title: "x" } },
  ]

  for (const call of badCalls) {
    const body = await rpc(handle, "tools/call", call)
    assert.equal(body.result?.isError, true, `expected error for ${JSON.stringify(call)}`)
  }
  assert.equal(dbCalls, 0)
})

Deno.test("mcp: tools/call executes find_notes, create, log_habit_day and delete using verified JWT session and empty pending", async () => {
  const seenTokens: string[] = []
  const applied: Op[] = []
  const snap = {
    notebooks: [
      {
        id: "nb1",
        user_id: "u1",
        name: "Estudio",
        status: "active" as const,
        started_at: null,
        finished_at: null,
        icon: null,
        source: null,
        area: null,
        imported: false,
        deleted_at: null,
        created_at: "2026-01-01T00:00:00Z",
      },
    ],
    notes: [
      {
        id: "n1",
        title: "Hooks de React",
        notebook_id: "nb1",
        position: 0,
        kind: "note" as const,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ],
    reads: [],
    habits: [
      {
        id: "h1",
        user_id: "u1",
        name: "Leer",
        icon: null,
        kind: "good" as const,
        metric: "count" as const,
        target: 20,
        period: "day" as const,
        days: null,
        tracks: null,
        deleted_at: null,
        created_at: "2026-01-01T00:00:00Z",
      },
    ],
    habitLog: [],
    assets: [],
    operations: [],
  }

  const handle = makeHandler({
    openSession: (jwt) => {
      seenTokens.push(jwt)
      return {
        view: {
          snapshot: async () => snap,
          note: async () => {
            throw new Error("list mode must not read body")
          },
          pending: () => new Set<string>(),
        },
        applyOp: async (op) => {
          applied.push(op)
        },
      }
    },
  })

  const findRes = await rpc(handle, "tools/call", { name: "find_notes", arguments: { query: "   " } })
  assert.equal(findRes.result?.isError, false)
  const findText: string = findRes.result?.content?.[0]?.text ?? ""
  assert.match(findText, /Notas: 1/)
  assert.match(findText, /Hooks de React/)
  assert.doesNotMatch(findText, /pendiente="si"/)

  const createRes = await rpc(handle, "tools/call", {
    name: "create",
    arguments: { entity: "note", title: "Nueva", content: "Hola", notebook_id: "nb1" },
  })
  assert.equal(createRes.result?.isError, false)
  assert.equal(applied.length, 1)
  assert.equal(applied[0].entity, "notes")
  assert.equal(applied[0].before, null)
  assert.equal((applied[0].after as { title?: string }).title, "Nueva")

  const logRes = await rpc(handle, "tools/call", {
    name: "log_habit_day",
    arguments: { habit_id: "h1", amount: 15, day: "2026-05-10" },
  })
  assert.equal(logRes.result?.isError, false)
  assert.equal(applied.length, 2)
  assert.equal(applied[1].entity, "habit_log")
  assert.deepEqual(applied[1].after, {
    habit_id: "h1",
    day: "2026-05-10",
    amount: 15,
    target: 20,
  })

  for (const [entity, id, table] of [
    ["notebook", "nb1", "notebooks"],
    ["note", "n1", "notes"],
    ["habit", "h1", "habits"],
  ]) {
    const res = await rpc(handle, "tools/call", { name: "delete", arguments: { entity, id } })
    assert.equal(res.result?.isError, false, entity)
    const op = applied.at(-1)!
    assert.equal(op.entity, table)
    // before no nulo: applyOp hace UPDATE, no INSERT.
    assert.notEqual(op.before, null)
    const after = op.after as { id: string; deleted_at: string }
    assert.deepEqual(Object.keys(after), ["id", "deleted_at"])
    assert.equal(after.id, id)
    assert.ok(!Number.isNaN(Date.parse(after.deleted_at)))
  }
  assert.equal(applied.length, 5)

  const missingRes = await rpc(handle, "tools/call", {
    name: "delete",
    arguments: { entity: "note", id: "nope" },
  })
  assert.equal(missingRes.result?.isError, true)
  assert.equal(applied.length, 5)

  assert.deepEqual(seenTokens, Array(7).fill("valid-jwt"))

  const unknownRes = await rpc(handle, "tools/call", { name: "delete_note", arguments: {} })
  assert.equal(unknownRes.result?.isError, true)
})
