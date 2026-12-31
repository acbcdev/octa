import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { TooltipProvider } from "@/core/ui/tooltip"
import type { OAuthGrant, StorageMode } from "@/core/store/types"

const mockStore = vi.hoisted(() => ({
  mode: "supabase" as StorageMode,
  oauth: {
    getAuthorizationDetails: vi.fn(),
    approveAuthorization: vi.fn(),
    denyAuthorization: vi.fn(),
    listGrants: vi.fn<() => Promise<OAuthGrant[]>>(),
    revokeGrant: vi.fn<(clientId: string) => Promise<void>>(),
  },
}))

const mockToast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
}))

vi.mock("@/core/store", () => ({
  store: mockStore,
}))

vi.mock("sonner", () => ({
  toast: mockToast,
}))

import { Settings } from "@/settings/settings"

function renderSettings(onClose = vi.fn()) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return {
    onClose,
    ...render(
      <QueryClientProvider client={qc}>
        <TooltipProvider>
          <Settings onClose={onClose} />
        </TooltipProvider>
      </QueryClientProvider>,
    ),
  }
}

function openMcpTab() {
  const tab = screen.getByRole("tab", { name: "Conexiones MCP" })
  fireEvent.mouseDown(tab, { button: 0 })
  return tab
}

beforeEach(() => {
  vi.resetAllMocks()
  mockStore.mode = "supabase"
  mockStore.oauth.listGrants.mockResolvedValue([])
  mockStore.oauth.revokeGrant.mockResolvedValue(undefined)
})

describe("Conexiones MCP en Ajustes", () => {
  it("aparece bajo el grupo Agente y en modo local muestra aviso sin llamar a listGrants()", () => {
    mockStore.mode = "local"
    renderSettings()

    const tablist = screen.getByRole("tablist")
    const agenteLabel = within(tablist).getByText("Agente")
    const skillsTab = within(tablist).getByRole("tab", { name: "Skills" })
    const mcpTab = within(tablist).getByRole("tab", { name: "Conexiones MCP" })
    const datosLabel = within(tablist).getByText("Datos")

    expect(
      agenteLabel.compareDocumentPosition(mcpTab) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      skillsTab.compareDocumentPosition(mcpTab) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      mcpTab.compareDocumentPosition(datosLabel) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    openMcpTab()
    expect(mcpTab).toHaveAttribute("aria-selected", "true")
    expect(screen.getByRole("heading", { name: "Conexiones MCP" })).toBeVisible()
    expect(
      screen.getByText(/solo (aplican|están disponibles) con una cuenta Supabase/i),
    ).toBeVisible()
    expect(mockStore.oauth.listGrants).not.toHaveBeenCalled()
    expect(screen.queryByRole("radio", { name: "Claude Code" })).not.toBeInTheDocument()
  })

  it("en modo Supabase lista clientes con origen, fecha y scopes", async () => {
    mockStore.oauth.listGrants.mockResolvedValue([
      {
        client: {
          id: "claude-1",
          name: "Claude Desktop",
          uri: "https://claude.ai/mcp",
          logoUri: "",
        },
        scopes: ["openid", "email", "offline_access"],
        grantedAt: "2026-10-15T12:00:00.000Z",
      },
      {
        client: {
          id: "cursor-1",
          name: "Cursor",
          uri: "",
          logoUri: "",
        },
        scopes: [],
        grantedAt: "2026-11-02T12:00:00.000Z",
      },
    ])
    renderSettings()
    openMcpTab()

    expect(await screen.findByText("Claude Desktop")).toBeVisible()
    expect(screen.getByText("https://claude.ai")).toBeVisible()
    expect(screen.getByText("openid")).toBeVisible()
    expect(screen.getByText("email")).toBeVisible()
    expect(screen.getByText("offline_access")).toBeVisible()
    expect(screen.getByText(/15 oct 2026/i)).toBeVisible()

    expect(screen.getByText("Cursor", { selector: "p" })).toBeVisible()
    expect(screen.getByText(/2 nov 2026/i)).toBeVisible()
    expect(screen.getAllByRole("button", { name: "Revocar" })).toHaveLength(2)
    expect(mockStore.oauth.listGrants).toHaveBeenCalledTimes(1)
  })

  it("cada cliente autorizado lleva su logo, o el enchufe si no lo conocemos", async () => {
    const grant = (name: string): OAuthGrant => ({
      client: { id: name, name, uri: "", logoUri: "" },
      scopes: [],
      grantedAt: "2026-12-31T12:00:00.000Z",
    })
    mockStore.oauth.listGrants.mockResolvedValue([
      grant("Google Antigravity"),
      grant("Cliente desconocido"),
    ])
    renderSettings()
    openMcpTab()

    const [known, unknown] = (await screen.findAllByRole("button", { name: "Revocar" })).map(
      (button) => button.closest("div"),
    )
    expect(known?.querySelector("svg")).toHaveAttribute("viewBox", "0 0 16 15")
    expect(unknown?.querySelector("svg")).toHaveClass("lucide-plug")
  })

  it("muestra el snippet del cliente elegido", () => {
    renderSettings()
    openMcpTab()
    const snippet = () => document.querySelector("pre")?.textContent

    expect(snippet()).toContain("claude mcp add --transport http octa https://octa.acbc.dev/mcp")

    fireEvent.click(screen.getByRole("radio", { name: "Grok" }))
    expect(snippet()).toBe("grok mcp add -s user octa https://octa.acbc.dev/mcp")

    fireEvent.click(screen.getByRole("radio", { name: "Antigravity" }))
    expect(snippet()).toBe("agy mcp add octa https://octa.acbc.dev/mcp")

    fireEvent.click(screen.getByRole("radio", { name: "Otro" }))
    expect(snippet()).toBe("https://octa.acbc.dev/mcp")
  })

  it("sin clientes autorizados muestra el estado vacío", async () => {
    renderSettings()
    openMcpTab()

    expect(await screen.findByText("Sin conexiones.")).toBeVisible()
    expect(screen.queryByRole("button", { name: "Revocar" })).not.toBeInTheDocument()
  })

  it("muestra estado de error si listGrants() falla y permite reintentar", async () => {
    mockStore.oauth.listGrants
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce([])
    renderSettings()
    openMcpTab()

    const alert = await screen.findByRole("alert")
    expect(within(alert).getByText(/no pudimos cargar/i)).toBeVisible()

    fireEvent.click(within(alert).getByRole("button", { name: "Reintentar" }))
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument())
    expect(mockStore.oauth.listGrants).toHaveBeenCalledTimes(2)
  })

  it("revocar pide confirmación inline, Cancelar/Esc limpian sin revocar y confirmar quita el cliente y muestra toast", async () => {
    const claude: OAuthGrant = {
      client: {
        id: "claude-1",
        name: "Claude Desktop",
        uri: "https://claude.ai",
        logoUri: "",
      },
      scopes: ["openid", "email"],
      grantedAt: "2026-10-15T12:00:00.000Z",
    }
    const cursor: OAuthGrant = {
      client: {
        id: "cursor-1",
        name: "Cursor",
        uri: "",
        logoUri: "",
      },
      scopes: ["openid"],
      grantedAt: "2026-11-02T12:00:00.000Z",
    }
    mockStore.oauth.listGrants
      .mockResolvedValueOnce([claude, cursor])
      .mockResolvedValueOnce([cursor])
    const { onClose } = renderSettings()
    openMcpTab()

    await screen.findByText("Claude Desktop")

    // Primer clic en Revocar solo abre confirmación inline; no llama revokeGrant.
    fireEvent.click(screen.getAllByRole("button", { name: "Revocar" })[0])
    expect(mockStore.oauth.revokeGrant).not.toHaveBeenCalled()
    expect(screen.getByRole("button", { name: "Sí, revocar" })).toBeVisible()

    // Cancelar cierra la confirmación.
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByRole("button", { name: "Sí, revocar" })).not.toBeInTheDocument()
    expect(mockStore.oauth.revokeGrant).not.toHaveBeenCalled()

    // Esc limpia la confirmación sin cerrar el dialog de Ajustes.
    fireEvent.click(screen.getAllByRole("button", { name: "Revocar" })[0])
    expect(screen.getByRole("button", { name: "Sí, revocar" })).toBeVisible()
    fireEvent.keyDown(window, { key: "Escape" })
    expect(screen.queryByRole("button", { name: "Sí, revocar" })).not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    expect(mockStore.oauth.revokeGrant).not.toHaveBeenCalled()

    // Confirmar llama revokeGrant, refresca la lista y muestra toast de éxito.
    fireEvent.click(screen.getAllByRole("button", { name: "Revocar" })[0])
    fireEvent.click(screen.getByRole("button", { name: "Sí, revocar" }))

    await screen.findByText("Cursor", { selector: "p" })
    expect(mockStore.oauth.revokeGrant).toHaveBeenCalledWith("claude-1")
    await screen.findByRole("button", { name: "Revocar" })
    expect(screen.queryByText("Claude Desktop")).not.toBeInTheDocument()
    expect(mockToast.success).toHaveBeenCalledWith("Acceso revocado para Claude Desktop")
    expect(mockToast.error).not.toHaveBeenCalled()
  })

  it("si revokeGrant falla muestra toast de error y mantiene el cliente en la lista", async () => {
    mockStore.oauth.listGrants.mockResolvedValue([
      {
        client: {
          id: "claude-1",
          name: "Claude Desktop",
          uri: "https://claude.ai",
          logoUri: "",
        },
        scopes: ["openid"],
        grantedAt: "2026-10-15T12:00:00.000Z",
      },
    ])
    mockStore.oauth.revokeGrant.mockRejectedValueOnce({ message: "No se pudo revocar" })
    renderSettings()
    openMcpTab()

    await screen.findByText("Claude Desktop")
    fireEvent.click(screen.getByRole("button", { name: "Revocar" }))
    fireEvent.click(screen.getByRole("button", { name: "Sí, revocar" }))

    await waitFor(() => {
      expect(mockToast.error).toHaveBeenCalledWith("No se pudo revocar")
      expect(screen.getByRole("button", { name: "Sí, revocar" })).toBeEnabled()
    })
    expect(screen.getByText("Claude Desktop")).toBeVisible()
    expect(mockToast.success).not.toHaveBeenCalled()
  })
})
