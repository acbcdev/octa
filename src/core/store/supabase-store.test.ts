import { beforeEach, expect, test, vi } from "vitest"
import { supabaseStore } from "@/core/store/supabase-store"

const oauth = {
  getAuthorizationDetails: vi.fn(),
  approveAuthorization: vi.fn(),
  denyAuthorization: vi.fn(),
  listGrants: vi.fn(),
  revokeGrant: vi.fn(),
}

vi.mock("@/core/lib/supabase", () => ({
  getSupabase: () => ({ auth: { oauth } }),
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
