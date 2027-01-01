import { beforeEach, expect, test, vi } from "vitest"
import { supabaseStore } from "@/core/store/supabase-store"
import type { ImportedOperation } from "@/core/types/database"

const auth = {
  signInWithOtp: vi.fn(),
  verifyOtp: vi.fn(),
  oauth: {
    getAuthorizationDetails: vi.fn(),
    approveAuthorization: vi.fn(),
    denyAuthorization: vi.fn(),
    listGrants: vi.fn(),
    revokeGrant: vi.fn(),
  },
}
const oauth = auth.oauth

// PostgREST de mentira: responde las filas de cada tabla y nunca más de 1.000 por request.
const tables: Record<string, { id: string }[]> = {}
const failing: Record<string, Error> = {}
const from = (table: string) => {
  const reply = (start = 0, end = Infinity) =>
    Promise.resolve(
      failing[table]
        ? { data: null, error: failing[table] }
        : {
            data: (tables[table] ?? []).slice(start, Math.min(end + 1, start + 1000)),
            error: null,
          },
    )
  const query = (): object =>
    Object.assign(reply(), {
      select: query,
      is: query,
      not: query,
      order: query,
      range: reply,
      maybeSingle: () => reply().then((r) => ({ ...r, data: r.data?.[0] ?? null })),
    })
  return query()
}

const functions = { invoke: vi.fn() }
const rpc = vi.fn()

vi.mock("@/core/lib/supabase", () => ({
  getSupabase: () => ({ auth, from, functions, rpc }),
}))

const store = supabaseStore()

beforeEach(() => {
  vi.clearAllMocks()
  for (const t of Object.keys(tables)) delete tables[t]
  for (const t of Object.keys(failing)) delete failing[t]
})

test("getAuthorizationDetails mapea detalles de consentimiento a camelCase", async () => {
  oauth.getAuthorizationDetails.mockResolvedValue({
    data: {
      authorization_id: "auth-1",
      redirect_uri: "https://client.example/callback",
      client: {
        id: "client-1",
        name: "Claude Desktop",
        uri: "https://claude.ai",
        logo_uri: "https://claude.ai/logo.png",
      },
      user: { id: "u1", email: "user@example.com" },
      scope: "openid email  offline_access",
    },
    error: null,
  })

  const res = await store.oauth.getAuthorizationDetails("auth-1")
  expect(oauth.getAuthorizationDetails).toHaveBeenCalledWith("auth-1")
  expect(res).toEqual({
    authorizationId: "auth-1",
    redirectUri: "https://client.example/callback",
    client: {
      id: "client-1",
      name: "Claude Desktop",
      uri: "https://claude.ai",
      logoUri: "https://claude.ai/logo.png",
    },
    userEmail: "user@example.com",
    scopes: ["openid", "email", "offline_access"],
  })
})

test("getAuthorizationDetails devuelve redirectUrl cuando ya fue consentido", async () => {
  oauth.getAuthorizationDetails.mockResolvedValue({
    data: { redirect_url: "https://client.example/callback?code=123" },
    error: null,
  })

  const res = await store.oauth.getAuthorizationDetails("auth-1")
  expect(res).toEqual({ redirectUrl: "https://client.example/callback?code=123" })
})

test("approveAuthorization y denyAuthorization pasan skipBrowserRedirect: true", async () => {
  oauth.approveAuthorization.mockResolvedValue({
    data: { redirect_url: "https://client.example/callback?code=ok" },
    error: null,
  })
  oauth.denyAuthorization.mockResolvedValue({
    data: { redirect_url: "https://client.example/callback?error=access_denied" },
    error: null,
  })

  await expect(store.oauth.approveAuthorization("auth-1")).resolves.toEqual({
    redirectUrl: "https://client.example/callback?code=ok",
  })
  expect(oauth.approveAuthorization).toHaveBeenCalledWith("auth-1", { skipBrowserRedirect: true })

  await expect(store.oauth.denyAuthorization("auth-1")).resolves.toEqual({
    redirectUrl: "https://client.example/callback?error=access_denied",
  })
  expect(oauth.denyAuthorization).toHaveBeenCalledWith("auth-1", { skipBrowserRedirect: true })
})

test("listGrants y revokeGrant delegan en supabase.auth.oauth", async () => {
  oauth.listGrants.mockResolvedValue({
    data: [
      {
        client: {
          id: "c1",
          name: "MCP Client",
          uri: "https://mcp.example",
          logo_uri: "",
        },
        scopes: ["openid", "email"],
        granted_at: "2026-12-21T00:00:00Z",
      },
    ],
    error: null,
  })
  oauth.revokeGrant.mockResolvedValue({ data: {}, error: null })

  await expect(store.oauth.listGrants()).resolves.toEqual([
    {
      client: {
        id: "c1",
        name: "MCP Client",
        uri: "https://mcp.example",
        logoUri: "",
      },
      scopes: ["openid", "email"],
      grantedAt: "2026-12-21T00:00:00Z",
    },
  ])

  await store.oauth.revokeGrant("c1")
  expect(oauth.revokeGrant).toHaveBeenCalledWith({ clientId: "c1" })
})

test("listGrants normaliza uri y logo_uri ausentes a string vacío", async () => {
  oauth.listGrants.mockResolvedValue({
    data: [
      {
        client: { id: "c1", name: "MCP Client" },
        scopes: ["openid"],
        granted_at: "2026-12-21T00:00:00Z",
      },
    ],
    error: null,
  })

  const [grant] = await store.oauth.listGrants()
  expect(grant.client).toEqual({ id: "c1", name: "MCP Client", uri: "", logoUri: "" })
})

test("propaga errores de supabase.auth.oauth", async () => {
  const err = new Error("expired")
  oauth.getAuthorizationDetails.mockResolvedValue({ data: null, error: err })
  oauth.approveAuthorization.mockResolvedValue({ data: null, error: err })
  oauth.denyAuthorization.mockResolvedValue({ data: null, error: err })
  oauth.listGrants.mockResolvedValue({ data: null, error: err })
  oauth.revokeGrant.mockResolvedValue({ data: null, error: err })

  await expect(store.oauth.getAuthorizationDetails("x")).rejects.toThrow("expired")
  await expect(store.oauth.approveAuthorization("x")).rejects.toThrow("expired")
  await expect(store.oauth.denyAuthorization("x")).rejects.toThrow("expired")
  await expect(store.oauth.listGrants()).rejects.toThrow("expired")
  await expect(store.oauth.revokeGrant("x")).rejects.toThrow("expired")
})

test("signIn envía el código OTP sin emailRedirectTo y propaga errores", async () => {
  auth.signInWithOtp.mockResolvedValue({ data: {}, error: null })

  await store.auth.signIn("ana@example.com")
  expect(auth.signInWithOtp).toHaveBeenCalledWith({ email: "ana@example.com" })

  auth.signInWithOtp.mockResolvedValue({ data: {}, error: new Error("rate limit") })
  await expect(store.auth.signIn("ana@example.com")).rejects.toThrow("rate limit")
})

test("verifyOtp verifica el código con type 'email' y propaga errores", async () => {
  auth.verifyOtp.mockResolvedValue({ data: {}, error: null })

  await store.auth.verifyOtp("ana@example.com", "12345678")
  expect(auth.verifyOtp).toHaveBeenCalledWith({
    email: "ana@example.com",
    token: "12345678",
    type: "email",
  })

  auth.verifyOtp.mockResolvedValue({
    data: {},
    error: new Error("Token has expired or is invalid"),
  })
  await expect(store.auth.verifyOtp("ana@example.com", "00000000")).rejects.toThrow(
    "Token has expired or is invalid",
  )
})

test.each([1000, 2500])("snapshot trae %i Operaciones sin perder ni repetir", async (count) => {
  tables.assets = [{ id: "a" }]
  tables.operations = Array.from({ length: count }, (_, i) => ({ id: String(i) }))
  const snap = await store.snapshot()
  expect(snap.assets).toHaveLength(1)
  expect(new Set(snap.operations.map((o) => o.id)).size).toBe(count)
  expect(snap.operations).toHaveLength(count)
})

test("snapshot trae todos los Guardados, más allá de una página", async () => {
  tables.saved_items = Array.from({ length: 2500 }, (_, i) => ({ id: String(i) }))
  expect(new Set((await store.snapshot()).saved.map((i) => i.id)).size).toBe(2500)
})

test("snapshot falla si no puede leer las Operaciones, en vez de devolverlas vacías", async () => {
  failing.operations = new Error("sin red")
  await expect(store.snapshot()).rejects.toThrow("sin red")
})

test("sin la migración de Ver luego el resto carga igual; cualquier otro error no se tapa", async () => {
  tables.notebooks = [{ id: "n" }]
  failing.saved_items = Object.assign(new Error("no existe"), { code: "PGRST205" })
  await expect(store.snapshot()).resolves.toMatchObject({ notebooks: [{ id: "n" }], saved: [] })
  failing.saved_items = new Error("sin red")
  await expect(store.snapshot()).rejects.toThrow("sin red")
})

test("sin la migración de Metas el resto carga igual; cualquier otro error no se tapa", async () => {
  tables.notebooks = [{ id: "n" }]
  const missing = Object.assign(new Error("no existe"), { code: "PGRST205" })
  failing.goals = missing
  failing.goal_log = missing
  await expect(store.snapshot()).resolves.toMatchObject({
    notebooks: [{ id: "n" }],
    goals: [],
    goalLog: [],
  })
  failing.goals = new Error("sin red")
  await expect(store.snapshot()).rejects.toThrow("sin red")
})

test("sin la migración de Gastos el resto carga igual; cualquier otro error no se tapa", async () => {
  tables.notebooks = [{ id: "n" }]
  for (const table of ["accounts", "movements"]) {
    failing[table] = Object.assign(new Error("no existe"), { code: "PGRST205" })
    await expect(store.snapshot()).resolves.toMatchObject({ notebooks: [{ id: "n" }], [table]: [] })
    failing[table] = new Error("sin red")
    await expect(store.snapshot()).rejects.toThrow("sin red")
    delete failing[table]
  }
})

test("importOperations guarda el lote en una sola llamada y propaga su error", async () => {
  const batch = [{ symbol: "AAPL", import_key: "k" } as ImportedOperation]
  rpc.mockResolvedValue({ data: ["k"], error: null })
  await expect(store.importOperations(batch)).resolves.toEqual(["k"])
  expect(rpc).toHaveBeenCalledWith("import_operations", { batch })

  rpc.mockResolvedValue({ data: null, error: new Error("sin red") })
  await expect(store.importOperations(batch)).rejects.toThrow("sin red")
})

test("importedKeys trae las claves de todas las páginas y propaga su error", async () => {
  tables.operations = Array.from({ length: 1500 }, (_, i) => ({
    id: String(i),
    import_key: `k${i}`,
  }))
  expect(new Set(await store.importedKeys()).size).toBe(1500)

  failing.operations = new Error("sin red")
  await expect(store.importedKeys()).rejects.toThrow("sin red")
})

test("refreshMarket llama a la función market y propaga su error", async () => {
  functions.invoke.mockResolvedValue({ data: { updated: 2, failed: ["Apple"] }, error: null })
  await expect(store.refreshMarket(true)).resolves.toEqual({ updated: 2, failed: ["Apple"] })
  expect(functions.invoke).toHaveBeenCalledWith("market", { body: { force: true } })

  functions.invoke.mockResolvedValue({ data: null, error: new Error("sin red") })
  await expect(store.refreshMarket(false)).rejects.toThrow("sin red")
})

test("buscar y cotizar rechazan la respuesta de una función market sin desplegar", async () => {
  functions.invoke.mockResolvedValue({ data: { updated: 0, failed: [] }, error: null })
  await expect(store.searchAssets("apple")).rejects.toThrow("desactualizada")
  await expect(store.quoteAssets([{ symbol: "AAPL", kind: "stock" }])).rejects.toThrow()
  await expect(store.assetDrawdown({ symbol: "AAPL", kind: "stock" })).rejects.toThrow()
  await expect(store.marketSeries("general")).rejects.toThrow("desactualizada")
})

test("sin la migración de Suscripciones y fechas el resto carga igual; otro error no se tapa", async () => {
  tables.notebooks = [{ id: "n" }]
  failing.due_items = Object.assign(new Error("no existe"), { code: "PGRST205" })
  await expect(store.snapshot()).resolves.toMatchObject({ notebooks: [{ id: "n" }], due: [] })
  failing.due_items = new Error("sin red")
  await expect(store.snapshot()).rejects.toThrow("sin red")
})
