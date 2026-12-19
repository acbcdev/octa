import { act, renderHook } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useLayoutEffect, type ReactNode } from "react"
import type { ModelMessage } from "ai"
import { useAgentChat } from "@/agent/use-agent-chat"
import type { ProviderConfig } from "@/core/agent/provider"
import type { Op } from "@/core/agent/tool"

// Seam del hilo: el modelo/turno son falsos; lo que se prueba es qué limpia "Nuevo chat".
const edit: Op = {
  entity: "notes",
  label: "Editar nota «X»",
  before: { id: "n1", content: "a" } as never,
  after: { id: "n1", content: "b" } as never,
}

vi.mock("@/core/agent/provider", async (orig) => ({
  ...(await orig<object>()),
  createModel: async () => ({}),
}))
const turns: { messages: ModelMessage[] }[] = []
// Si se setea, el próximo turno espera a que el test lo suelte (turno "en vuelo").
let gate: Promise<void> | null = null
// Forma del próximo turno: "error" = el Proveedor tira; "malformed" = tool-call inválido.
let next: "ok" | "error" | "malformed" = "ok"
vi.mock("@/core/agent/turn", () => ({
  runTurn: async (o: {
    messages: ModelMessage[]
    onApplied: (ops: Op[], inverse: Op[]) => void
  }) => {
    turns.push(o)
    await gate
    if (next === "error") throw new Error("401 Unauthorized")
    o.onApplied([edit], [{ ...edit, before: edit.after, after: edit.before! }])
    return {
      messages: [{ role: "assistant", content: "listo" }],
      text: "listo",
      steps: 1,
      usage: { input: 10, output: 5 },
      finish: next === "malformed" ? "malformed" : "stop",
      malformed: next === "malformed" ? "{bad json" : undefined,
      proposal: { ops: [edit] },
    }
  },
}))

const provider: ProviderConfig = {
  id: "p",
  kind: "anthropic",
  name: "A",
  apiKey: "k",
  models: [{ id: "m", visible: true }],
}
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
)

test("/skill args llega al modelo como instrucción del turno; /foo va como texto", async () => {
  const { result } = renderHook(() => useAgentChat(provider, "m"), { wrapper })
  await act(() => result.current.send("/resumir esta nota", null as never))

  const content = turns.at(-1)!.messages.at(-1)!.content as { type: string; text: string }[]
  expect(content[0].text).toBe("/resumir esta nota") // lo que ve el usuario
  expect(content[1].text).toContain('<skill nombre="resumir">')
  expect(content[1].text).toContain("Argumentos: esta nota")

  act(() => result.current.reset())
  await act(() => result.current.send("/foo bar", null as never))
  expect(turns.at(-1)!.messages.at(-1)!.content).toBe("/foo bar")
})

test("Nuevo chat limpia hilo, Propuesta, pila de undo y tokens", async () => {
  const { result } = renderHook(() => useAgentChat(provider, "m"), { wrapper })
  await act(() => result.current.send("hola", null as never))

  expect(result.current.messages).toHaveLength(2)
  expect(result.current.proposal?.status).toBe("pending")
  expect(result.current.undoable).toEqual(["Editar nota «X»"])
  expect(result.current.tokens).toEqual({ input: 10, output: 5 })

  act(() => result.current.reset())

  expect(result.current.messages).toEqual([])
  expect(result.current.proposal).toBeNull()
  expect(result.current.last).toBeNull()
  expect(result.current.undoable).toEqual([])
  expect(result.current.tokens).toEqual({ input: 0, output: 0 })
})

describe("historial", () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => (next = "ok"))

  test("cargar otro Chat deja todo el estado del turno en idle", async () => {
    const { result } = renderHook(() => useAgentChat(provider, "m"), { wrapper })
    await act(() => result.current.send("primero", null as never))
    const first = result.current.chatId
    act(() => result.current.discard())
    const idle = () => {
      const { error, retryable, malformed, last, proposal, blocked, undoable } = result.current
      expect({ error, retryable, malformed, last, proposal, blocked, undoable }).toEqual({
        error: null,
        retryable: false,
        malformed: null,
        last: null,
        proposal: null,
        blocked: null,
        undoable: [],
      })
    }

    // Un Chat que termina en error.
    act(() => result.current.reset())
    next = "error"
    await act(() => result.current.send("a", null as never))
    expect(result.current.error).toBe("401 Unauthorized")
    expect(result.current.retryable).toBe(true)
    act(() => result.current.openChat(first))
    idle()

    // Otro que deja una línea mal formada y una Propuesta (descartada: la pendiente bloquea el cambio).
    act(() => result.current.reset())
    next = "malformed"
    await act(() => result.current.send("b", null as never))
    // Correr un turno ya limpió el error del anterior.
    expect(result.current.error).toBeNull()
    expect(result.current.malformed).toBe("{bad json")
    expect(result.current.undoable).not.toEqual([])
    act(() => result.current.discard())
    expect(result.current.proposal?.status).toBe("discarded")
    act(() => result.current.openChat(first))
    expect(result.current.chatId).toBe(first)
    idle()
  })

  test("persiste el chat, abrir uno vuelve a sus mensajes y borrar el activo pasa a uno nuevo", async () => {
    const { result } = renderHook(() => useAgentChat(provider, "m"), { wrapper })
    await act(() => result.current.send("primero", null as never))
    const first = result.current.chatId
    expect(result.current.chats.map((c) => c.id)).toEqual([first])

    act(() => result.current.discard()) // la Propuesta pendiente bloquea el cambio
    act(() => result.current.reset())
    expect(result.current.chatId).not.toBe(first)
    await act(() => result.current.send("segundo", null as never))
    expect(result.current.chats).toHaveLength(2)

    act(() => result.current.discard())
    act(() => result.current.openChat(first))
    expect(result.current.chatId).toBe(first)
    expect(result.current.messages[0]).toMatchObject({ content: "primero" })
    expect(result.current.undoable).toEqual([]) // el undo no persiste

    act(() => result.current.remove(first))
    expect(result.current.chats).toHaveLength(1)
    expect(result.current.messages).toEqual([])
    expect(result.current.chatId).not.toBe(first)
  })

  test("borrar el chat activo con un turno en vuelo no lo resucita al terminar", async () => {
    const { result } = renderHook(() => useAgentChat(provider, "m"), { wrapper })
    let release!: () => void
    gate = new Promise((r) => (release = r))
    let sending!: Promise<void>
    act(() => {
      sending = result.current.send("en vuelo", null as never)
    })
    const id = result.current.chatId
    expect(result.current.busy).toBe(true)
    act(() => result.current.remove(id))
    expect(result.current.chats).toEqual([])

    gate = null
    release()
    await act(() => sending)

    expect(result.current.chats).toEqual([])
    expect(JSON.parse(localStorage.getItem("agent.chats")!)).toEqual([])
    expect(result.current.messages).toEqual([])
    expect(result.current.proposal).toBeNull()
  })

  test("con una Propuesta pendiente no se puede cambiar de chat", async () => {
    const { result } = renderHook(() => useAgentChat(provider, "m"), { wrapper })
    await act(() => result.current.send("a", null as never))
    const id = result.current.chatId
    expect(result.current.canSwitch).toBe(false)
    act(() => result.current.openChat("otro"))
    expect(result.current.chatId).toBe(id)
  })
})

describe("chat indicado por la ruta", () => {
  beforeEach(() => {
    localStorage.setItem(
      "agent.chats",
      JSON.stringify([
        { id: "reciente", messages: [{ role: "user", content: "Otro hilo" }] },
        { id: "guardado", messages: [{ role: "user", content: "Hilo del enlace" }] },
      ]),
    )
    next = "ok"
  })

  test("el primer commit ya muestra el hilo del enlace y navegar no muestra el anterior", () => {
    const commits: string[] = []
    const { rerender } = renderHook(
      ({ id }) => {
        const chat = useAgentChat(provider, "m", id)
        useLayoutEffect(() => {
          commits.push(`${chat.chatId}:${chat.messages[0]?.content}`)
        })
      },
      { wrapper, initialProps: { id: "guardado" } },
    )
    expect(commits).toEqual(["guardado:Hilo del enlace"])

    commits.length = 0
    rerender({ id: "reciente" })
    expect(commits).toEqual(["reciente:Otro hilo"])
  })

  test("un enlace sin chat usa el más reciente, que también reemplaza al activo al borrarlo", () => {
    const { result, rerender } = renderHook(({ id }) => useAgentChat(provider, "m", id), {
      wrapper,
      initialProps: { id: "ausente" },
    })
    expect(result.current.chatId).toBe("reciente")
    rerender({ id: "reciente" })
    act(() => result.current.remove("reciente"))
    expect(result.current.chatId).toBe("guardado")
    expect(result.current.messages[0]).toMatchObject({ content: "Hilo del enlace" })
  })

  test("una navegación externa no interrumpe el turno ni descarta la propuesta pendiente", async () => {
    const { result, rerender } = renderHook(({ id }) => useAgentChat(provider, "m", id), {
      wrapper,
      initialProps: { id: "guardado" },
    })
    let release!: () => void
    gate = new Promise<void>((resolve) => (release = resolve))
    try {
      let sending!: Promise<void>
      act(() => {
        sending = result.current.send("en curso", null)
      })
      expect(result.current.busy).toBe(true)
      rerender({ id: "reciente" })
      expect(result.current.chatId).toBe("guardado")

      release()
      await act(() => sending)
      expect(result.current.proposal?.status).toBe("pending")
      rerender({ id: "guardado" })
      rerender({ id: "reciente" })
      expect(result.current.chatId).toBe("guardado")
      expect(result.current.proposal?.status).toBe("pending")
    } finally {
      gate = null
      release()
    }
  })
})
