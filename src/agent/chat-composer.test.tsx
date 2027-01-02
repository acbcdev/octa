import { useState } from "react"
import { fireEvent, screen, waitFor } from "@testing-library/react"
import type { ModelMessage } from "ai"
import { AgentSurface } from "@/agent/agent-ui"
import { useAgentUi } from "@/agent/agent-ui-context"
import { ChatComposer, type ChatComposerProps } from "@/agent/chat-composer"
import { userMessage, type Attachment, type Picked } from "@/core/agent/attachments"
import type { OpenContext } from "@/core/agent/prompt"
import type { AgentSettings, ProviderConfig } from "@/core/agent/provider"
import type { Skill } from "@/core/agent/skills"
import { note, notebook, renderApp } from "@/test/harness"

const provider: ProviderConfig = {
  id: "p1",
  kind: "anthropic",
  name: "Anthropic",
  apiKey: "sk-test",
  models: [{ id: "claude-sonnet", visible: true }],
}

const settings: AgentSettings = {
  providers: [provider],
  active: { providerId: provider.id, modelId: "claude-sonnet" },
}

const skills: Skill[] = [
  { name: "resumir", description: "Resume la nota", prompt: "Resumí" },
  { name: "traducir", description: "Traduce texto", prompt: "Traducí" },
]

function baseProps(over: Partial<ChatComposerProps> = {}): ChatComposerProps {
  return {
    open: null,
    skills,
    caps: undefined,
    messages: [],
    busy: false,
    settings,
    active: { provider, modelId: "claude-sonnet" },
    meter: null,
    onSend: vi.fn(),
    onStop: vi.fn(),
    onNewChat: vi.fn(),
    ...over,
  }
}

function typeIn(textarea: HTMLTextAreaElement, value: string, caret = value.length) {
  fireEvent.change(textarea, { target: { value, selectionStart: caret, selectionEnd: caret } })
  textarea.setSelectionRange(caret, caret)
  fireEvent.select(textarea, { target: { selectionStart: caret, selectionEnd: caret } })
}

test("precedencia de teclado: @ menu captura ↑↓/Enter antes que historial y envío, adjunta sin duplicar", async () => {
  const nb = notebook({ id: "nb1", name: "Física" })
  const n1 = note({ id: "n1", notebook_id: "nb1", title: "Cinemática" })
  const n2 = note({ id: "n2", notebook_id: "nb1", title: "Dinámica" })
  const onSend = vi.fn()

  renderApp(
    <AgentSurface onOpenSettings={vi.fn()}>
      <ChatComposer
        {...baseProps({
          messages: [{ role: "user", content: "mensaje previo" }],
          onSend,
        })}
      />
    </AgentSurface>,
    { notebooks: [nb], notes: [n1, n2] },
  )

  const input = screen.getByLabelText("Mensaje al Agente") as HTMLTextAreaElement
  typeIn(input, "revisá @")

  // El menú @ está abierto con las notas del localStore.
  await waitFor(() => expect(screen.getAllByRole("option").length).toBeGreaterThan(0))

  // ↑↓ navega el menú @, no dispara historial de borradores.
  fireEvent.keyDown(input, { key: "ArrowDown" })
  expect(input.value).toBe("revisá @")

  // Enter elige la opción activa y la adjunta como chip; no envía el mensaje.
  fireEvent.keyDown(input, { key: "Enter" })
  expect(onSend).not.toHaveBeenCalled()
  await waitFor(() => expect(screen.getByLabelText("Quitar adjunto")).toBeInTheDocument())
  expect(input.value).toBe("revisá ")

  // Re-abrir @: la referencia ya adjuntada no se vuelve a ofrecer (flujo único sin duplicados).
  typeIn(input, "revisá @")
  await waitFor(() => expect(screen.getAllByRole("option").length).toBeGreaterThan(0))
  const options = screen.getAllByRole("option")
  const attachedLabel = screen
    .getByLabelText("Quitar adjunto")
    .parentElement?.querySelector("span")?.textContent
  expect(options.every((o) => !o.textContent?.includes(attachedLabel!))).toBe(true)

  // Escape cierra el menú @ sin enviar.
  fireEvent.keyDown(input, { key: "Escape" })
  expect(screen.queryByRole("listbox", { name: "Contexto" })).toBeNull()
})

test("precedencia de teclado: / menu filtra skills, captura ↑↓/Enter y Escape permite enviar", () => {
  const onSend = vi.fn()
  renderApp(
    <AgentSurface onOpenSettings={vi.fn()}>
      <ChatComposer
        {...baseProps({
          messages: [{ role: "user", content: "anterior" }],
          onSend,
        })}
      />
    </AgentSurface>,
  )

  const input = screen.getByLabelText("Mensaje al Agente") as HTMLTextAreaElement

  // `/` en medio del texto no abre el menú.
  typeIn(input, "hola /res")
  expect(screen.queryByRole("listbox", { name: "Comandos y skills" })).toBeNull()

  // `/` al inicio sí abre el menú.
  typeIn(input, "/res")
  expect(screen.getByRole("listbox", { name: "Comandos y skills" })).toBeInTheDocument()
  expect(screen.getByRole("option", { name: /\/resumir/ })).toBeInTheDocument()

  // ArrowUp no dispara historial mientras `/` está abierto.
  fireEvent.keyDown(input, { key: "ArrowUp" })
  expect(input.value).toBe("/res")

  // Enter completa `/resumir ` y no envía.
  fireEvent.keyDown(input, { key: "Enter" })
  expect(onSend).not.toHaveBeenCalled()
  expect(input.value).toBe("/resumir ")

  // Ahora que el menú `/` ya se cerró, Enter envía el mensaje.
  fireEvent.keyDown(input, { key: "Enter" })
  expect(onSend).toHaveBeenCalledWith("/resumir", null, [])
  expect(input.value).toBe("")
})

test("/new desde el menú slash limpia el borrador y llama onNewChat sin enviar", () => {
  const onSend = vi.fn()
  const onNewChat = vi.fn()
  renderApp(
    <AgentSurface onOpenSettings={vi.fn()}>
      <ChatComposer {...baseProps({ onSend, onNewChat })} />
    </AgentSurface>,
  )

  const input = screen.getByLabelText("Mensaje al Agente") as HTMLTextAreaElement
  typeIn(input, "/new")
  expect(screen.getByRole("listbox", { name: "Comandos y skills" })).toBeInTheDocument()

  fireEvent.keyDown(input, { key: "Enter" })
  expect(onNewChat).toHaveBeenCalledTimes(1)
  expect(onSend).not.toHaveBeenCalled()
  expect(input.value).toBe("")
})

test("historial ↑↓ recorre mensajes con adjuntos y skills vía inspectUserMessage y conserva borrador", () => {
  const att: Attachment = {
    kind: "text",
    tag: "nota",
    attrs: { id: "n1", titulo: "Apuntes" },
    body: "contenido largo",
  }
  const messages: ModelMessage[] = [
    userMessage("primero con adjunto", [att]),
    { role: "assistant", content: "ok" },
    userMessage("/resumir capítulo 2", [att], {
      name: "resumir",
      prompt: "Resumí",
      args: "capítulo 2",
    }),
    { role: "assistant", content: "listo" },
  ]

  renderApp(
    <AgentSurface onOpenSettings={vi.fn()}>
      <ChatComposer {...baseProps({ messages })} />
    </AgentSurface>,
  )

  const input = screen.getByLabelText("Mensaje al Agente") as HTMLTextAreaElement
  typeIn(input, "borrador actual")

  fireEvent.keyDown(input, { key: "ArrowUp" })
  expect(input.value).toBe("/resumir capítulo 2")

  fireEvent.keyDown(input, { key: "ArrowUp" })
  expect(input.value).toBe("primero con adjunto")

  fireEvent.keyDown(input, { key: "ArrowDown" })
  expect(input.value).toBe("/resumir capítulo 2")

  fireEvent.keyDown(input, { key: "ArrowDown" })
  expect(input.value).toBe("borrador actual")
})

test("ciclo de vida del chip de contexto: descartar lo quita del turno y cambiar de Note lo reinicia", () => {
  const onSend = vi.fn()
  const noteA: OpenContext = { kind: "nota", id: "n1", title: "Nota A" }
  const noteB: OpenContext = { kind: "nota", id: "n2", title: "Nota B" }

  function Switcher() {
    const [open, setOpen] = useState<OpenContext>(noteA)
    return (
      <>
        <button type="button" onClick={() => setOpen(noteB)}>
          Cambiar nota
        </button>
        <ChatComposer {...baseProps({ open, onSend })} />
      </>
    )
  }

  renderApp(
    <AgentSurface onOpenSettings={vi.fn()}>
      <Switcher />
    </AgentSurface>,
  )

  expect(screen.getByText("Nota A")).toBeInTheDocument()

  // Descartar el chip de contexto para Nota A.
  fireEvent.click(screen.getByLabelText("Quitar contexto"))
  expect(screen.queryByText("Nota A")).toBeNull()

  const input = screen.getByLabelText("Mensaje al Agente") as HTMLTextAreaElement
  typeIn(input, "pregunta sin contexto")
  fireEvent.keyDown(input, { key: "Enter" })
  expect(onSend).toHaveBeenLastCalledWith("pregunta sin contexto", null, [])

  // Cambiar a Nota B: el chip de contexto se reinicia y vuelve a aparecer.
  fireEvent.click(screen.getByRole("button", { name: "Cambiar nota" }))
  expect(screen.getByText("Nota B")).toBeInTheDocument()

  typeIn(input, "pregunta con nota B")
  fireEvent.keyDown(input, { key: "Enter" })
  expect(onSend).toHaveBeenLastCalledWith("pregunta con nota B", noteB, [])
})

test("consume adjuntos pendientes de ask() en useAgentUi, los adjunta como chip y enfoca el input", async () => {
  const onSend = vi.fn()
  const pendingPicked: Picked = {
    label: "Selección del editor",
    attachment: { kind: "text", tag: "seleccion", attrs: {}, body: "párrafo citado" },
  }

  function Harness() {
    const { ask } = useAgentUi()
    return (
      <>
        <button type="button" onClick={() => ask(pendingPicked)}>
          Preguntar
        </button>
        <ChatComposer {...baseProps({ onSend })} />
      </>
    )
  }

  renderApp(
    <AgentSurface onOpenSettings={vi.fn()}>
      <Harness />
    </AgentSurface>,
  )

  fireEvent.click(screen.getByRole("button", { name: "Preguntar" }))

  await waitFor(() => expect(screen.getByText("Selección del editor")).toBeInTheDocument())
  const input = screen.getByLabelText("Mensaje al Agente") as HTMLTextAreaElement
  expect(document.activeElement).toBe(input)

  typeIn(input, "explicame esto")
  fireEvent.keyDown(input, { key: "Enter" })
  expect(onSend).toHaveBeenCalledWith("explicame esto", null, [pendingPicked.attachment])
})

test("estado busy: muestra botón Detener y Enter no envía", () => {
  const onSend = vi.fn()
  const onStop = vi.fn()
  renderApp(
    <AgentSurface onOpenSettings={vi.fn()}>
      <ChatComposer {...baseProps({ busy: true, onSend, onStop })} />
    </AgentSurface>,
  )

  const input = screen.getByLabelText("Mensaje al Agente") as HTMLTextAreaElement
  typeIn(input, "no debería enviarse")
  fireEvent.keyDown(input, { key: "Enter" })
  expect(onSend).not.toHaveBeenCalled()

  fireEvent.click(screen.getByLabelText("Detener"))
  expect(onStop).toHaveBeenCalledTimes(1)
})

test("menú adjuntar (+) comparte flujo de referencias con @ y no ofrece lo ya adjunto", async () => {
  const nb = notebook({ id: "nb1", name: "Química" })
  const n1 = note({ id: "n1", notebook_id: "nb1", title: "Estequiometría" })
  const n2 = note({ id: "n2", notebook_id: "nb1", title: "Termodinámica" })
  const onSend = vi.fn()

  renderApp(
    <AgentSurface onOpenSettings={vi.fn()}>
      <ChatComposer {...baseProps({ onSend })} />
    </AgentSurface>,
    { notebooks: [nb], notes: [n1, n2] },
  )

  // Abrir el menú `+` y elegir "Estequiometría".
  fireEvent.click(screen.getByLabelText("Adjuntar"))
  await waitFor(() =>
    expect(screen.getByRole("option", { name: /Estequiometría/ })).toBeInTheDocument(),
  )
  fireEvent.click(screen.getByRole("option", { name: /Estequiometría/ }))

  await waitFor(() => expect(screen.getByText("Estequiometría")).toBeInTheDocument())

  // Ahora escribir `@`: "Estequiometría" ya está adjunta, así que no aparece de nuevo.
  const input = screen.getByLabelText("Mensaje al Agente") as HTMLTextAreaElement
  typeIn(input, "@")
  await waitFor(() => expect(screen.getAllByRole("option").length).toBeGreaterThan(0))
  expect(screen.queryByRole("option", { name: /Estequiometría/ })).toBeNull()
  expect(screen.getByRole("option", { name: /Termodinámica/ })).toBeInTheDocument()

  // Enviar pasa el adjunto resuelto desde localStore.
  typeIn(input, "resumí la nota")
  fireEvent.keyDown(input, { key: "Enter" })
  expect(onSend).toHaveBeenCalledTimes(1)
  const [text, context, attachments] = onSend.mock.calls[0]
  expect(text).toBe("resumí la nota")
  expect(context).toBeNull()
  expect(attachments).toHaveLength(1)
  expect(attachments[0]).toMatchObject({ kind: "text", tag: "nota", attrs: { id: "n1" } })
})

test("casos borde: mail con @ no abre menciones, Shift+Enter no envía, multilínea no dispara historial", () => {
  const onSend = vi.fn()
  renderApp(
    <AgentSurface onOpenSettings={vi.fn()}>
      <ChatComposer
        {...baseProps({
          messages: [{ role: "user", content: "mensaje viejo" }],
          onSend,
        })}
      />
    </AgentSurface>,
  )

  const input = screen.getByLabelText("Mensaje al Agente") as HTMLTextAreaElement

  // Mail pegado a palabra no abre `@`.
  typeIn(input, "escribí a a@b.com")
  expect(screen.queryByRole("listbox", { name: "Contexto" })).toBeNull()

  // Shift+Enter no envía.
  fireEvent.keyDown(input, { key: "Enter", shiftKey: true })
  expect(onSend).not.toHaveBeenCalled()

  // En segunda línea de texto multilínea, ArrowUp no dispara historial.
  typeIn(input, "línea 1\nlínea 2", 15)
  fireEvent.keyDown(input, { key: "ArrowUp" })
  expect(input.value).toBe("línea 1\nlínea 2")
})

test("compose() deja el texto escrito sin enviarlo", async () => {
  const onSend = vi.fn()
  function Harness() {
    const { compose } = useAgentUi()
    return (
      <>
        <button type="button" onClick={() => compose("/resumir ")}>
          Generar
        </button>
        <ChatComposer {...baseProps({ onSend })} />
      </>
    )
  }
  renderApp(
    <AgentSurface onOpenSettings={vi.fn()}>
      <Harness />
    </AgentSurface>,
  )
  fireEvent.click(screen.getByRole("button", { name: "Generar" }))
  const input = screen.getByLabelText("Mensaje al Agente")
  await waitFor(() => expect(input).toHaveValue("/resumir "))
  expect(input).toHaveFocus()
  expect(onSend).not.toHaveBeenCalled()
})
