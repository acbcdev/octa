import { beforeEach, expect, test, vi } from "vitest"
import { supabaseStore } from "@/core/store/supabase-store"

const auth = {
  signInWithOtp: vi.fn(),
  oauth: {
    getAuthorizationDetails: vi.fn(),
    approveAuthorization: vi.fn(),
    denyAuthorization: vi.fn(),
    listGrants: vi.fn(),
    revokeGrant: vi.fn(),
  },
}
const oauth = auth.oauth

vi.mock("@/core/lib/supabase", () => ({
  getSupabase: () => ({ auth }),
}))

const store = supabaseStore()

beforeEach(() => {
  vi.clearAllMocks()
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

test("signIn usa window.location.origin por defecto y con next='/'", async () => {
  auth.signInWithOtp.mockResolvedValue({ data: {}, error: null })

  await store.auth.signIn("ana@example.com")
  expect(auth.signInWithOtp).toHaveBeenLastCalledWith({
    email: "ana@example.com",
    options: { emailRedirectTo: window.location.origin },
  })

  await store.auth.signIn("ana@example.com", "/")
  expect(auth.signInWithOtp).toHaveBeenLastCalledWith({
    email: "ana@example.com",
    options: { emailRedirectTo: window.location.origin },
  })
})

test("signIn preserva next válido (authorization_id) en emailRedirectTo", async () => {
  auth.signInWithOtp.mockResolvedValue({ data: {}, error: null })

  await store.auth.signIn("ana@example.com", "/oauth/consent?authorization_id=abc")
  expect(auth.signInWithOtp).toHaveBeenCalledWith({
    email: "ana@example.com",
    options: { emailRedirectTo: `${window.location.origin}/oauth/consent?authorization_id=abc` },
  })
})

test("signIn rechaza next cross-origin o protocol-relative y cae a origin", async () => {
  auth.signInWithOtp.mockResolvedValue({ data: {}, error: null })

  for (const bad of ["https://evil.example/phish", "//evil.example/phish", "/login?next=/foo"]) {
    await store.auth.signIn("ana@example.com", bad)
    expect(auth.signInWithOtp).toHaveBeenLastCalledWith({
      email: "ana@example.com",
      options: { emailRedirectTo: window.location.origin },
    })
  }
})
