import assert from "node:assert/strict"
import type { Op } from "@/core/agent/tool"
import { EMPTY_SNAPSHOT } from "@/core/store/types"
import type { ImportedOperation } from "@/investments/import"
import fixture from "../../tests/0019_import_batch.json" with { type: "json" }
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
    rateOn: async (day) => {
      if (!TRM[day]) throw new Error(`No hay TRM publicada para ${day}`)
      return TRM[day]
    },
    openSession: () => ({
      view: {
        snapshot: async () => EMPTY_SNAPSHOT,
        note: async () => {
          throw new Error("unexpected note read")
        },
        pending: () => new Set<string>(),
      },
      applyOp: async (_op: Op) => {},
      importOperations: async () => [],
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
  assert.match(instructions, /import_operations[^.]*lote completo[^.]*confirmaci/i)
})

Deno.test("mcp: tools/list returns the 8 agentTools plus import_operations, with annotations and write confirmation notices", async () => {
  const handle = makeHandler()
  const body = await rpc(handle, "tools/list")
  const tools = body.result?.tools as Array<{
    name: string
    description: string
    annotations: { readOnlyHint: boolean; destructiveHint: boolean }
  }>
  assert.deepEqual(
    tools.map((t) => t.name),
    [
      "get_overview",
      "find_notes",
      "read_note",
      "get_habits",
      "log_habit_day",
      "create",
      "update",
      "delete",
      "import_operations",
    ],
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

  assert.equal(byName.get("import_operations")?.annotations.readOnlyHint, false)
  assert.equal(byName.get("import_operations")?.annotations.destructiveHint, false)
  assert.match(byName.get("import_operations")?.description ?? "", /lote completo/)

  for (const writeName of ["create", "update", "delete", "log_habit_day", "import_operations"]) {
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
      importOperations: async () => {
        dbCalls++
        return []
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
    trm: null,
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
        importOperations: async () => [],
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

// TRM por día, con el mismo fallo que `trmOn` cuando no hay publicación.
const TRM: Record<string, number> = { "2026-01-02": 4000, "2026-01-03": 4100, "2026-01-05": 4050 }

// Sesión falsa que escribe como `import_operations` (migración 0019): omite las claves que ya
// existen, aunque la fila esté editada o borrada, y devuelve las claves creadas.
function ledger() {
  const rows = new Map<string, ImportedOperation & { deleted_at?: string }>()
  const handle = makeHandler({
    openSession: () => ({
      view: {
        snapshot: async () => EMPTY_SNAPSHOT,
        note: async () => {
          throw new Error("unexpected note read")
        },
        pending: () => new Set<string>(),
      },
      applyOp: async () => {},
      importOperations: async (batch) => {
        const created = batch.filter((op) => !rows.has(op.import_key))
        for (const op of created) rows.set(op.import_key, { ...op })
        return created.map((op) => op.import_key)
      },
    }),
  })
  const importBatch = async (operations: unknown[], broker = "xtb") => {
    const body = await rpc(handle, "tools/call", {
      name: "import_operations",
      arguments: { broker, operations },
    })
    return {
      isError: body.result?.isError as boolean,
      text: body.result?.content?.[0]?.text as string,
    }
  }
  return { rows, importBatch }
}

const BUY = {
  instrument: "stock",
  symbol: "AAPL.US",
  name: "Apple",
  type: "buy",
  day: "2026-01-02",
  quantity: 10,
  price: 100,
  currency: "USD",
}
const SELL = {
  instrument: "crypto",
  symbol: "btc",
  type: "sell",
  day: "2026-01-03",
  quantity: 0.5,
  price: 90000,
  currency: "USDT",
  fee: 45,
  fee_currency: "USDT",
  reason: "Rebalanceo",
}
const DIVIDEND = {
  instrument: "stock",
  symbol: "BRK.B.US",
  type: "dividend",
  day: "2026-01-05",
  amount: 2.4,
  currency: "COP",
  // Distinta de la TRM de ese día (4050): la tasa de la fila gana.
  rate: 3990,
}

Deno.test("import_operations: writes the batch the SQL function reads, taking the day's TRM when a row has no rate", async () => {
  const { rows, importBatch } = ledger()
  const res = await importBatch([BUY, SELL, DIVIDEND])
  assert.equal(res.isError, false, res.text)
  // El mismo fixture que carga supabase/tests/0019_import_operations.test.sql.
  assert.deepEqual([...rows.values()], fixture)
  assert.match(res.text, /3 creadas, 0 omitidas/)
})

Deno.test("import_operations: importing the same batch twice creates nothing and names what was skipped", async () => {
  const { rows, importBatch } = ledger()
  const first = await importBatch([BUY, SELL])
  assert.equal(
    first.text,
    [
      "Importación xtb: 2 creadas, 0 omitidas por repetidas.",
      "Creadas:",
      "- fila 1: compra AAPL 2026-01-02, 10 × 100 USD, comisión 0, tasa 4000",
      "- fila 2: venta BTC 2026-01-03, 0.5 × 90000 USDT, comisión 45, tasa 4100",
    ].join("\n"),
  )

  const second = await importBatch([BUY, SELL])
  assert.equal(second.isError, false)
  assert.equal(rows.size, 2)
  assert.match(second.text, /^Importación xtb: 0 creadas, 2 omitidas por repetidas\./)
  assert.doesNotMatch(second.text, /Creadas:/)

  // Un archivo más amplio: sólo entra lo nuevo.
  const wider = await importBatch([BUY, DIVIDEND])
  assert.equal(
    wider.text,
    [
      "Importación xtb: 1 creadas, 1 omitidas por repetidas.",
      "Creadas:",
      "- fila 2: dividendo BRK.B 2026-01-05, 2.4 COP, comisión 0, tasa 3990",
      "Omitidas por repetidas:",
      "- fila 1: compra AAPL 2026-01-02, 10 × 100 USD, comisión 0, tasa 4000",
    ].join("\n"),
  )
})

Deno.test("import_operations: two identical buys on the same day in one batch are two Operations", async () => {
  const { rows, importBatch } = ledger()
  const res = await importBatch([BUY, BUY])
  assert.match(res.text, /2 creadas, 0 omitidas/)
  assert.deepEqual(
    [...rows.keys()],
    ["xtb|2026-01-02|AAPL|buy|10.00000000|1000.00|1", "xtb|2026-01-02|AAPL|buy|10.00000000|1000.00|2"],
  )

  const again = await importBatch([BUY, BUY])
  assert.match(again.text, /0 creadas, 2 omitidas/)
  assert.equal(rows.size, 2)
})

// Cada fila mala va después de una buena: nada se guarda y el error nombra la fila 2.
async function assertRejected(cases: Array<[unknown, RegExp]>) {
  for (const [bad, reason] of cases) {
    const { rows, importBatch } = ledger()
    const res = await importBatch([BUY, bad])
    assert.equal(res.isError, true, `aceptó ${JSON.stringify(bad)}`)
    assert.match(res.text, /fila 2/)
    assert.match(res.text, reason, `${JSON.stringify(bad)} → ${res.text}`)
    assert.equal(rows.size, 0)
  }
}

const without = (row: Record<string, unknown>, key: string) =>
  Object.fromEntries(Object.entries(row).filter(([k]) => k !== key))

Deno.test("import_operations: a malformed row saves nothing and the error names it", async () => {
  await assertRejected([
    ["AAPL", /objeto/],
    [without(BUY, "symbol"), /requiere: symbol/],
    [without(BUY, "currency"), /requiere: currency/],
    [{ ...BUY, fees: 3 }, /no acepta: fees/],
    [{ ...BUY, quantity: "10" }, /quantity/],
    [{ ...BUY, day: "2026-02-30" }, /day/],
    [{ ...BUY, type: "split" }, /type/],
  ])
})

Deno.test("import_operations: a row that breaks an Operation rule saves nothing and the error names it", async () => {
  await assertRejected([
    [without(BUY, "price"), /compra.*price/],
    [without(SELL, "quantity"), /venta.*quantity/],
    [{ ...BUY, amount: 1000 }, /compra.*amount/],
    [{ ...DIVIDEND, quantity: 1 }, /dividendo.*quantity/],
    [without(DIVIDEND, "amount"), /dividendo.*amount/],
    [{ ...BUY, quantity: 0 }, /quantity/],
    [{ ...BUY, price: -1 }, /price/],
    [{ ...DIVIDEND, amount: 0 }, /amount/],
    [{ ...BUY, fee: -1, fee_currency: "USD" }, /fee/],
    [{ ...BUY, rate: 0 }, /rate/],
    [{ ...BUY, reason: "una\ndos" }, /reason/],
    // Sin rate y sin TRM publicada no se inventa una tasa.
    [{ ...BUY, day: "2026-06-01" }, /No hay TRM/],
  ])
})

Deno.test("import_operations: rejects a batch that is not a non-empty list", async () => {
  for (const operations of [[], "AAPL", { ...BUY }]) {
    const { rows, importBatch } = ledger()
    const res = await importBatch(operations as unknown[])
    assert.equal(res.isError, true, JSON.stringify(operations))
    assert.match(res.text, /operations/)
    assert.equal(rows.size, 0)
  }
})

Deno.test("import_operations: rejects ETFs, CFDs, symbols that are not .US stocks or spot coins", async () => {
  await assertRejected([
    [{ ...BUY, instrument: "etf", symbol: "VOO.US" }, /ETF/],
    [{ ...BUY, instrument: "cfd" }, /CFD/],
    [{ ...BUY, instrument: "future" }, /instrument/],
    [{ ...BUY, symbol: "AAPL" }, /\.US/],
    [{ ...BUY, symbol: "CSPX.UK" }, /\.US/],
    [{ ...SELL, symbol: "BTCUSDT" }, /solo la moneda/],
    [{ ...SELL, symbol: "BTC/USDT" }, /solo la moneda/],
  ])
})

Deno.test("import_operations: rejects currencies outside USD, USDT, USDC and COP, fees included", async () => {
  await assertRejected([
    [{ ...BUY, currency: "EUR" }, /USD, USDT, USDC, COP/],
    [{ ...SELL, fee_currency: "BNB" }, /comisión en BNB/],
    [{ ...SELL, fee_currency: undefined }, /fee_currency/],
    // La comisión se guarda en la moneda de la Operación: sin convertir, pesos y dólares no se mezclan.
    [{ ...BUY, fee: 5000, fee_currency: "COP" }, /comisión en COP/],
  ])
})

Deno.test("import_operations: USD, USDT and USDC count 1:1, and symbols are stored without .US", async () => {
  const { rows, importBatch } = ledger()
  const res = await importBatch([
    { ...BUY, symbol: " aapl.us ", currency: "USDC", fee: 1, fee_currency: "usd" },
  ])
  assert.equal(res.isError, false, res.text)
  const [row] = rows.values()
  assert.equal(row.symbol, "AAPL")
  assert.equal(row.fee, 1)
})
