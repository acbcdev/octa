import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import type { AuthUser, OAuthAuthorizationRequest, StorageMode } from "@/core/store/types"

const mockStore = vi.hoisted(() => {
  let authListener: ((user: AuthUser | null) => void) | null = null
  return {
    mode: "supabase" as StorageMode,
    auth: {
      getUser: vi.fn<() => Promise<AuthUser | null>>(),
      onChange: vi.fn((cb: (user: AuthUser | null) => void) => {
        authListener = cb
        return () => {
          if (authListener === cb) authListener = null
        }
      }),
      signIn: vi.fn(),
      verifyOtp: vi.fn(),
      signOut: vi.fn(),
    },
    oauth: {
      getAuthorizationDetails: vi.fn(),
      approveAuthorization: vi.fn(),
      denyAuthorization: vi.fn(),
      listGrants: vi.fn(),
      revokeGrant: vi.fn(),
    },
    emitAuth(user: AuthUser | null) {
      authListener?.(user)
    },
  }
})

vi.mock("@/core/store", () => ({
  store: mockStore,
}))

import { App } from "@/app"
import { OAuthConsent } from "@/auth/oauth-consent"

const SAMPLE_REQUEST: OAuthAuthorizationRequest = {
  authorizationId: "abc",
  redirectUri: "https://claude.ai/api/mcp/auth_callback",
  client: {
    id: "client-1",
    name: "Claude Desktop",
    uri: "https://claude.ai",
    logoUri: "",
  },
  userEmail: "ana@example.com",
  scopes: ["openid", "email", "offline_access"],
}

function LocationProbe() {
  const { pathname, search } = useLocation()
  return <div data-testid="location">{`${pathname}${search}`}</div>
}

function renderConsent(route: string, redirect = vi.fn()) {
  return {
    redirect,
    ...render(
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path="/oauth/consent" element={<OAuthConsent redirect={redirect} />} />
          <Route path="/" element={<div data-testid="home">home</div>} />
        </Routes>
      </MemoryRouter>,
    ),
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mockStore.mode = "supabase"
  mockStore.auth.getUser.mockResolvedValue({ email: "ana@example.com" })
})

afterEach(() => {
  mockStore.emitAuth(null)
})

test("sin sesión, /oauth/consent?authorization_id=abc redirige a /login?next=... y al volver conserva authorization_id=abc", async () => {
  mockStore.auth.getUser.mockResolvedValue(null)
  mockStore.oauth.getAuthorizationDetails.mockResolvedValue(SAMPLE_REQUEST)

  mockStore.auth.signIn.mockResolvedValue(undefined)
  mockStore.auth.verifyOtp.mockImplementation(async () => {
    mockStore.emitAuth({ email: "ana@example.com" })
  })

  render(
    <MemoryRouter initialEntries={["/oauth/consent?authorization_id=abc"]}>
      <LocationProbe />
      <App />
    </MemoryRouter>,
  )

  await waitFor(() => {
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/login?next=%2Foauth%2Fconsent%3Fauthorization_id%3Dabc",
    )
  })

  fireEvent.change(await screen.findByPlaceholderText("tu@email.com"), {
    target: { value: "ana@example.com" },
  })
  fireEvent.click(screen.getByRole("button", { name: /siguiente/i }))

  const codeInput = await screen.findByLabelText(/código/i)
  fireEvent.change(codeInput, { target: { value: "12345678" } })
  fireEvent.click(screen.getByRole("button", { name: /^entrar$/i }))

  await waitFor(() => {
    expect(mockStore.auth.verifyOtp).toHaveBeenCalledWith("ana@example.com", "12345678")
    expect(screen.getByTestId("location")).toHaveTextContent("/oauth/consent?authorization_id=abc")
  })
  expect(await screen.findByText("Claude Desktop")).toBeInTheDocument()
  expect(mockStore.oauth.getAuthorizationDetails).toHaveBeenCalledWith("abc")
  // Fuera de Shell: no renderiza el sidebar.
  expect(screen.queryByText(/nuevo notebook/i)).not.toBeInTheDocument()
})

test("si getAuthorizationDetails devuelve redirectUrl, navega directo al cliente", async () => {
  mockStore.oauth.getAuthorizationDetails.mockResolvedValue({
    redirectUrl: "https://claude.ai/api/mcp/auth_callback?code=xyz",
  })

  const { redirect } = renderConsent("/oauth/consent?authorization_id=abc")

  await waitFor(() => {
    expect(redirect).toHaveBeenCalledWith("https://claude.ai/api/mcp/auth_callback?code=xyz")
  })
})

test("muestra cliente, origen de redirect_uri, scopes y explicación; Autorizar y Rechazar redirigen", async () => {
  mockStore.oauth.getAuthorizationDetails.mockResolvedValue(SAMPLE_REQUEST)
  mockStore.oauth.approveAuthorization.mockResolvedValue({
    redirectUrl: "https://claude.ai/api/mcp/auth_callback?code=ok",
  })
  mockStore.oauth.denyAuthorization.mockResolvedValue({
    redirectUrl: "https://claude.ai/api/mcp/auth_callback?error=access_denied",
  })

  const { redirect, unmount } = renderConsent("/oauth/consent?authorization_id=abc")

  expect(await screen.findByText("Claude Desktop")).toBeInTheDocument()
  expect(screen.getByText("https://claude.ai")).toBeInTheDocument()
  expect(screen.getByText("https://claude.ai/api/mcp/auth_callback")).toBeInTheDocument()
  expect(screen.getByText("openid")).toBeInTheDocument()
  expect(screen.getByText("email")).toBeInTheDocument()
  expect(screen.getByText(/podrá ver tu email$/i)).toBeInTheDocument()
  expect(screen.getByText("offline_access")).toBeInTheDocument()
  expect(
    screen.getByText(/leer, crear, modificar y borrar tus notas, notebooks y hábitos/i),
  ).toBeInTheDocument()
  // La migración 0018 le deja leer y escribir Activos y Operaciones: la pantalla lo dice.
  expect(
    screen.getByText(/leer, crear, modificar y borrar tus inversiones, incluidas las razones/i),
  ).toBeInTheDocument()
  expect(screen.getByText(/solo si vos iniciaste esta conexión/i)).toBeInTheDocument()
  expect(screen.getByText("ana@example.com")).toBeInTheDocument()

  fireEvent.click(screen.getByRole("button", { name: "Autorizar" }))
  await waitFor(() => {
    expect(mockStore.oauth.approveAuthorization).toHaveBeenCalledWith("abc")
    expect(redirect).toHaveBeenCalledWith("https://claude.ai/api/mcp/auth_callback?code=ok")
  })

  unmount()

  const deniedRedirect = vi.fn()
  renderConsent("/oauth/consent?authorization_id=abc", deniedRedirect)
  await screen.findByText("Claude Desktop")
  fireEvent.click(screen.getByRole("button", { name: "Rechazar" }))
  await waitFor(() => {
    expect(mockStore.oauth.denyAuthorization).toHaveBeenCalledWith("abc")
    expect(deniedRedirect).toHaveBeenCalledWith(
      "https://claude.ai/api/mcp/auth_callback?error=access_denied",
    )
  })
})

test('con redirect_uri de esquema custom muestra la URI como destino, no "null"', async () => {
  mockStore.oauth.getAuthorizationDetails.mockResolvedValue({
    ...SAMPLE_REQUEST,
    redirectUri: "cursor://oauth/callback",
  })

  renderConsent("/oauth/consent?authorization_id=abc")

  await screen.findByText("Claude Desktop")
  expect(screen.getByText("Te redirige a").nextElementSibling).toHaveTextContent(
    "cursor://oauth/callback",
  )
})

test("si Autorizar falla, muestra alerta y mantiene la pantalla para reintentar", async () => {
  mockStore.oauth.getAuthorizationDetails.mockResolvedValue(SAMPLE_REQUEST)
  mockStore.oauth.approveAuthorization.mockRejectedValueOnce(new Error("server down"))

  const { redirect } = renderConsent("/oauth/consent?authorization_id=abc")

  await screen.findByText("Claude Desktop")
  fireEvent.click(screen.getByRole("button", { name: "Autorizar" }))

  expect(await screen.findByRole("alert")).toBeInTheDocument()
  expect(redirect).not.toHaveBeenCalled()
  expect(screen.getByRole("button", { name: "Autorizar" })).toBeEnabled()
})

test("sin authorization_id muestra error legible sin llamar al store", async () => {
  renderConsent("/oauth/consent")

  expect(await screen.findByRole("alert")).toBeInTheDocument()
  expect(screen.getByText(/falta el identificador/i)).toBeInTheDocument()
  expect(mockStore.oauth.getAuthorizationDetails).not.toHaveBeenCalled()
  expect(screen.getByRole("link", { name: /volver a octa/i })).toHaveAttribute("href", "/")
})

test("si getAuthorizationDetails falla muestra error legible sin pantalla en blanco", async () => {
  mockStore.oauth.getAuthorizationDetails.mockRejectedValue(new Error("expired"))

  renderConsent("/oauth/consent?authorization_id=bad")

  expect(await screen.findByRole("alert")).toBeInTheDocument()
  expect(screen.getByText(/no pudimos cargar la solicitud/i)).toBeInTheDocument()
  expect(screen.getByRole("link", { name: /volver a octa/i })).toHaveAttribute("href", "/")
})

test("en modo local explica que OAuth solo funciona con Supabase", async () => {
  mockStore.mode = "local"

  renderConsent("/oauth/consent?authorization_id=abc")

  expect(await screen.findByText(/solo funciona con una cuenta Supabase/i)).toBeInTheDocument()
  expect(mockStore.oauth.getAuthorizationDetails).not.toHaveBeenCalled()
  expect(screen.getByRole("link", { name: /volver a octa/i })).toHaveAttribute("href", "/")
})
