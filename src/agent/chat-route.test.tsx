import { useEffect, useState } from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { AgentSurface } from "@/agent/agent-ui"
import { useAgentUi } from "@/agent/agent-ui-context"
import { AgentSidebar, ChatRoute, LazyAgentPanel } from "@/agent/agent-sidebar"
import { AgentDialogCard } from "@/agent/agent-dialog-card"
import { NoteDialog } from "@/review/note-dialog"
import { StreamedMock } from "@/agent/streamed-mock"
import { resetAgentChatForTest } from "@/agent/use-agent-chat"
import { saveAgentSettings } from "@/core/agent/provider"
import { TooltipProvider } from "@/core/ui/tooltip"
import { note } from "@/test/harness"

// Un turno que nunca termina: el Agente queda ocupado mientras se cambia de superficie.
vi.mock("@/core/agent/provider", async (orig) => ({
  ...(await orig<object>()),
  createModel: async () =>
    new StreamedMock({
      doGenerate: () => new Promise(() => {}),
    }),
}))

vi.mock("@/notes/notes.api", async (orig) => ({
  ...(await orig<object>()),
  useNoteDraft: (id: string) => ({
    title: `Nota ${id}`,
    flush: vi.fn(),
    getDoc: () => ({ type: "doc", content: [] }),
  }),
}))
vi.mock("@/notes/note-body", () => ({ NoteBody: () => null }))
vi.mock("@/notes/note-actions", () => ({ NoteActions: () => null }))

// AgentPanel es lazy: su import en frío, con la suite entera compitiendo por CPU, se pasa del
// timeout de 1s de findBy*. Precargarlo deja el primer render sincrónico.
beforeAll(() => import("@/agent/agent-panel"))

afterEach(() => {
  resetAgentChatForTest()
})

function chat(id: string, text: string, updatedAt: number) {
  return { id, createdAt: updatedAt, updatedAt, messages: [{ role: "user", content: text }] }
}

function seedProvider(chats: ReturnType<typeof chat>[] = []) {
  localStorage.clear()
  resetAgentChatForTest()
  saveAgentSettings({
    providers: [
      { id: "p", kind: "anthropic", name: "A", apiKey: "k", models: [{ id: "m", visible: true }] },
    ],
    active: { providerId: "p", modelId: "m" },
  })
  localStorage.setItem("agent.chats", JSON.stringify(chats))
}

function Probe() {
  const { pathname } = useLocation()
  const { surface, open, minimized, expanded, ask } = useAgentUi()
  return (
    <div>
      <span data-testid="path">{pathname}</span>
      <span data-testid="surface">{surface}</span>
      <span data-testid="open">{String(open)}</span>
      <span data-testid="minimized">{String(minimized)}</span>
      <span data-testid="expanded">{String(expanded)}</span>
      <button
        type="button"
        onClick={() =>
          ask({
            label: "Selección",
            attachment: { kind: "text", tag: "selection", attrs: {}, body: "fragmento" },
          })
        }
      >
        Preguntar
      </button>
    </div>
  )
}

function NotebookDock() {
  const { open, toggle } = useAgentUi()
  return (
    <div>
      <button type="button" onClick={toggle}>
        Toggle dock
      </button>
      {open && <LazyAgentPanel />}
    </div>
  )
}

// Misma composición que el Shell: sidebar fuera de notebooks, dock en notebook, ruta /chat/:id.
function HarnessApp({ openInitially = false }: { openInitially?: boolean }) {
  const { setOpen } = useAgentUi()
  useEffect(() => {
    if (openInitially) setOpen(true)
  }, [openInitially, setOpen])
  return (
    <>
      <Probe />
      <Routes>
        <Route path="/" element={<AgentSidebar />} />
        <Route path="/notebook/:id/*" element={<NotebookDock />} />
        <Route path="/chat/:id" element={<ChatRoute />} />
      </Routes>
    </>
  )
}

function setup(
  path: string,
  chats: ReturnType<typeof chat>[] = [],
  opts: { openInitially?: boolean; onOpenSettings?: () => void; withProvider?: boolean } = {},
) {
  if (opts.withProvider ?? true) seedProvider(chats)
  else {
    localStorage.clear()
    resetAgentChatForTest()
  }
  const onOpenSettings = opts.onOpenSettings ?? vi.fn()
  const result = render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[path]}>
          <AgentSurface onOpenSettings={onOpenSettings}>
            <HarnessApp openInitially={opts.openInitially ?? path === "/"} />
          </AgentSurface>
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  )
  return { ...result, onOpenSettings }
}

const path = () => screen.getByTestId("path").textContent
const surface = () => screen.getByTestId("surface").textContent

async function selectChatFromMenu(label: string) {
  fireEvent.pointerDown(await screen.findByRole("button", { name: "Chats" }), { button: 0 })
  fireEvent.click(await screen.findByText(label))
}

test("sidebar y ruta comparten UN hilo activo", async () => {
  setup("/", [chat("a", "pregunta A", 2), chat("b", "pregunta B", 1)])
  await screen.findByRole("button", { name: "Chats" })
  expect(surface()).toBe("sidebar")

  // Abrir B en el sidebar y pasar a grande: sigue siendo B (no un hilo nuevo ni el más reciente).
  await selectChatFromMenu("pregunta B")
  fireEvent.click(screen.getByRole("button", { name: "Abrir en grande" }))
  expect(path()).toBe("/chat/b")
  expect(surface()).toBe("route")
  expect(await screen.findByRole("button", { name: "Contraer" })).toBeInTheDocument()
  expect(screen.getByRole("button", { name: "Chats" })).toHaveTextContent("pregunta B")

  // Contraer vuelve al sidebar con el mismo hilo (sin historial previo cae a "/").
  fireEvent.click(screen.getByRole("button", { name: "Contraer" }))
  expect(path()).toBe("/")
  expect(surface()).toBe("sidebar")
  expect(await screen.findByRole("button", { name: "Abrir en grande" })).toBeInTheDocument()
  expect(screen.getByRole("button", { name: "Chats" })).toHaveTextContent("pregunta B")
})

test("id inexistente redirige al chat más reciente", async () => {
  setup("/chat/borrado", [chat("a", "pregunta A", 2), chat("b", "pregunta B", 1)])
  await screen.findByRole("button", { name: "Contraer" })
  expect(path()).toBe("/chat/a")
  expect(screen.getByRole("button", { name: "Chats" })).toHaveTextContent("pregunta A")
})

test("id inexistente sin chats cae a uno nuevo", async () => {
  setup("/chat/borrado", [])
  await screen.findByRole("button", { name: "Contraer" })
  expect(path()).toMatch(/^\/chat\/[0-9a-f-]{36}$/)
  expect(screen.getByRole("button", { name: "Chats" })).toHaveTextContent("Nuevo chat")
})

test("Cerrar en el sidebar cierra el Agente", async () => {
  setup("/", [])
  fireEvent.click(await screen.findByRole("button", { name: "Cerrar" }))
  expect(screen.getByTestId("open")).toHaveTextContent("false")
})

test("Cerrar en /chat/:id vuelve a la pantalla anterior con el panel cerrado", async () => {
  setup("/", [chat("a", "pregunta A", 2)])
  await selectChatFromMenu("pregunta A")
  fireEvent.click(screen.getByRole("button", { name: "Abrir en grande" }))
  expect(path()).toBe("/chat/a")

  fireEvent.click(await screen.findByRole("button", { name: "Cerrar" }))
  expect(path()).toBe("/")
  expect(screen.getByTestId("open")).toHaveTextContent("false")
})

test("dock de notebook oculta el botón Cerrar del header y expande a /chat/:id", async () => {
  setup("/notebook/nb1/n1", [chat("a", "pregunta A", 2)], { openInitially: true })
  await selectChatFromMenu("pregunta A")
  expect(surface()).toBe("dock")
  expect(screen.queryByRole("button", { name: "Cerrar" })).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole("button", { name: "Abrir en grande" }))
  expect(path()).toBe("/chat/a")
  expect(surface()).toBe("route")

  fireEvent.click(await screen.findByRole("button", { name: "Contraer" }))
  expect(path()).toBe("/notebook/nb1/n1")
  expect(surface()).toBe("dock")
  expect(screen.getByTestId("open")).toHaveTextContent("true")
})

test("ask() abre el sidebar cuando está cerrado y entrega el adjunto al composer", async () => {
  setup("/", [], { openInitially: false })
  expect(screen.getByTestId("open")).toHaveTextContent("false")

  fireEvent.click(screen.getByRole("button", { name: "Preguntar" }))
  expect(screen.getByTestId("open")).toHaveTextContent("true")
  expect(await screen.findByText("Selección")).toBeInTheDocument()
})

test("ask() en dock abre el panel del notebook y entrega el adjunto", async () => {
  setup("/notebook/nb1/n1", [], { openInitially: false })
  expect(surface()).toBe("dock")
  expect(screen.getByTestId("open")).toHaveTextContent("false")

  fireEvent.click(screen.getByRole("button", { name: "Preguntar" }))
  expect(screen.getByTestId("open")).toHaveTextContent("true")
  expect(await screen.findByText("Selección")).toBeInTheDocument()
})

test("AgentSetup sin Proveedor cierra la superficie activa (sidebar y ruta)", async () => {
  setup("/chat/x", [], { withProvider: false })
  expect(await screen.findByText("Sin Proveedor")).toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "Cerrar" }))
  expect(path()).toBe("/")
  expect(screen.getByTestId("open")).toHaveTextContent("false")
})

test("un turno en curso sobrevive al pasar del sidebar a la ruta (mismo hilo, no uno nuevo)", async () => {
  setup("/", [])
  fireEvent.change(await screen.findByRole("textbox", { name: "Mensaje al Agente" }), {
    target: { value: "hola" },
  })
  fireEvent.click(screen.getByRole("button", { name: "Enviar" }))
  expect(await screen.findByRole("button", { name: "Detener" })).toBeInTheDocument()

  fireEvent.click(screen.getByRole("button", { name: "Abrir en grande" }))
  expect(path()).toMatch(/^\/chat\//)
  // Mismo hilo (fuera de React): sigue ocupado y el mensaje enviado sigue en el hilo.
  expect(await screen.findByRole("button", { name: "Contraer" })).toBeInTheDocument()
  expect(screen.getByRole("button", { name: "Detener" })).toBeInTheDocument()
  expect(screen.getByText("Pensando…")).toBeInTheDocument()
  expect(screen.getByRole("button", { name: "Chats" })).toHaveTextContent("hola")
})

function DialogHarness({
  initialNoteId,
  initialOpen = true,
}: {
  initialNoteId: string
  initialOpen?: boolean
}) {
  const [noteId, setNoteId] = useState(initialNoteId)
  const [dialogOpen, setDialogOpen] = useState(initialOpen)
  const { surface: mode, open, minimized, expanded, ask } = useAgentUi()
  return (
    <div>
      <span data-testid="surface">{mode}</span>
      <span data-testid="open">{String(open)}</span>
      <span data-testid="minimized">{String(minimized)}</span>
      <span data-testid="expanded">{String(expanded)}</span>
      <span data-testid="dialog-open">{String(dialogOpen)}</span>
      <button
        type="button"
        data-testid="switch-note"
        onClick={() => setNoteId(noteId === "n1" ? "n2" : "n1")}
      >
        Cambiar nota
      </button>
      <button
        type="button"
        data-testid="ask-dialog"
        onClick={() =>
          ask({
            label: "Fragmento",
            attachment: { kind: "text", tag: "selection", attrs: {}, body: "texto" },
          })
        }
      >
        Preguntar
      </button>
      <NoteDialog
        note={note({ id: noteId, title: `Título ${noteId}` })}
        notebook={undefined}
        open={dialogOpen}
        marked={false}
        reads={0}
        onOpenChange={setDialogOpen}
        onMarkRead={() => {}}
        onExpand={() => {}}
        onDeleted={() => {}}
      />
    </div>
  )
}

function renderDialogHarness(initialNoteId: string, chats: ReturnType<typeof chat>[] = []) {
  seedProvider(chats)
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <MemoryRouter initialEntries={["/"]}>
          <AgentSurface onOpenSettings={vi.fn()}>
            <DialogHarness initialNoteId={initialNoteId} />
          </AgentSurface>
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  )
}

test("NoteDialog: ask() des-minimiza la card, Ampliar alterna ancho y Esc minimiza antes de cerrar el dialog", async () => {
  renderDialogHarness("n1")
  expect(screen.getByTestId("surface")).toHaveTextContent("dialog")
  expect(screen.getByTestId("minimized")).toHaveTextContent("true")

  // ask() abre la card flotante en el dialog y cierra el sidebar de fondo.
  fireEvent.click(screen.getByTestId("ask-dialog"))
  expect(screen.getByTestId("minimized")).toHaveTextContent("false")
  expect(screen.getByTestId("open")).toHaveTextContent("false")
  expect(await screen.findByText("Fragmento")).toBeInTheDocument()

  // Ampliar / Reducir en el dialog no navega a /chat/:id.
  fireEvent.click(screen.getByRole("button", { name: "Ampliar" }))
  expect(screen.getByTestId("expanded")).toHaveTextContent("true")
  expect(screen.getByRole("button", { name: "Reducir" })).toBeInTheDocument()

  // Primer Esc minimiza la card del Agente y mantiene el NoteDialog abierto.
  const dialog = screen.getByRole("dialog")
  fireEvent.keyDown(dialog, { key: "Escape" })
  await waitFor(() => expect(screen.getByTestId("minimized")).toHaveTextContent("true"))
  expect(screen.getByTestId("dialog-open")).toHaveTextContent("true")

  // Segundo Esc cierra el NoteDialog.
  fireEvent.keyDown(dialog, { key: "Escape" })
  await waitFor(() => expect(screen.getByTestId("dialog-open")).toHaveTextContent("false"))
})

test("cambiar de nota en NoteDialog reinicia el chat sin fugas entre instancias de AgentSurface", async () => {
  // Instancia 1: abre n1, selecciona un hilo existente y luego cambia a n2 -> reinicia a Nuevo chat.
  const first = renderDialogHarness("n1", [chat("c1", "hilo de n1", 10)])
  fireEvent.click(screen.getByRole("button", { name: "Abrir Agente" }))
  await selectChatFromMenu("hilo de n1")
  expect(screen.getByRole("button", { name: "Chats" })).toHaveTextContent("hilo de n1")

  fireEvent.click(screen.getByTestId("switch-note"))
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Chats" })).toHaveTextContent("Nuevo chat"),
  )
  first.unmount()

  // Instancia 2 (nuevo test/provider): sin haber reseteado ningún global, abrir n1 no dispara un
  // reset espurio (antes, `lastDialogNoteId` global seguía en "n2" y reseteaba el chat al montar).
  seedProvider([chat("c2", "hilo fresco", 20)])
  // Primero abrir el hilo en sidebar, luego montar NoteDialog en n1: el hilo debe sobrevivir porque
  // esta instancia de AgentSurface nunca vio otra nota en el diálogo.
  function CrossInstanceCheck() {
    const [dialogOpen, setDialogOpen] = useState(false)
    const { setOpen } = useAgentUi()
    useEffect(() => {
      setOpen(true)
    }, [setOpen])
    return (
      <>
        <AgentSidebar />
        <button type="button" data-testid="open-dialog" onClick={() => setDialogOpen(true)}>
          Abrir dialog
        </button>
        <NoteDialog
          note={note({ id: "n1", title: "Título n1" })}
          notebook={undefined}
          open={dialogOpen}
          marked={false}
          reads={0}
          onOpenChange={setDialogOpen}
          onMarkRead={() => {}}
          onExpand={() => {}}
          onDeleted={() => {}}
        />
      </>
    )
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <MemoryRouter initialEntries={["/"]}>
          <AgentSurface onOpenSettings={vi.fn()}>
            <CrossInstanceCheck />
          </AgentSurface>
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  )
  await selectChatFromMenu("hilo fresco")
  expect(screen.getByRole("button", { name: "Chats" })).toHaveTextContent("hilo fresco")

  fireEvent.click(screen.getByTestId("open-dialog"))
  fireEvent.click(screen.getByRole("button", { name: "Abrir Agente" }))
  expect(await screen.findByRole("button", { name: "Chats" })).toHaveTextContent("hilo fresco")
})

test("AgentDialogCard alterna entre lanzador y panel al hacer click", async () => {
  seedProvider([])
  function CardOnly() {
    const { mountDialogNote } = useAgentUi()
    return (
      <>
        <button type="button" onClick={() => mountDialogNote({ id: "n1", title: "N1" })}>
          Montar
        </button>
        <AgentDialogCard />
      </>
    )
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <MemoryRouter initialEntries={["/"]}>
          <AgentSurface onOpenSettings={vi.fn()}>
            <CardOnly />
          </AgentSurface>
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  )
  fireEvent.click(screen.getByRole("button", { name: "Montar" }))
  fireEvent.click(screen.getByRole("button", { name: "Abrir Agente" }))
  expect(await screen.findByRole("button", { name: "Minimizar" })).toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "Minimizar" }))
  expect(screen.getByRole("button", { name: "Abrir Agente" })).toBeInTheDocument()
})
