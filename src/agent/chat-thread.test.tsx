import { fireEvent, render, screen } from "@testing-library/react"
import type { ModelMessage } from "ai"
import { ChatThread, type ChatThreadState } from "@/agent/chat-thread"

function makeChat(overrides: Partial<ChatThreadState> = {}): ChatThreadState {
  return {
    chatId: "chat-1",
    messages: [],
    busy: false,
    proposal: null,
    approve: vi.fn(),
    discard: vi.fn(),
    undoable: [],
    blocked: null,
    undo: vi.fn(),
    live: { text: "", reasoning: "" },
    tool: null,
    error: null,
    retryable: false,
    retry: vi.fn(),
    malformed: null,
    last: null,
    resume: vi.fn(),
    ...overrides,
  }
}

describe("ChatThread", () => {
  it("mensaje del usuario: cerrado por defecto y se despliega al click", () => {
    render(
      <ChatThread
        chat={makeChat({
          messages: [{ role: "user", content: "Resumen de mis notas" }],
        })}
        context={null}
      />,
    )
    const btn = screen.getByRole("button", { name: "Resumen de mis notas" })
    expect(btn).toHaveAttribute("aria-expanded", "false")
    fireEvent.click(btn)
    expect(btn).toHaveAttribute("aria-expanded", "true")
  })

  it("razonamiento terminado: muestra duración, abre al click y renderiza texto inerte (no HTML)", () => {
    const messages = [
      {
        role: "assistant",
        content: [
          {
            type: "reasoning",
            text: "Miro la nota.",
            providerOptions: { octa: { thinkingMs: 3400 } },
          },
          {
            type: "reasoning",
            text: "<img src=x onerror=alert(1)>",
            providerOptions: { octa: { thinkingMs: 1000 } },
          },
        ],
      },
    ] as unknown as ModelMessage[]

    render(<ChatThread chat={makeChat({ messages })} context={null} />)

    expect(screen.queryByText("Miro la nota.")).toBeNull()
    fireEvent.click(screen.getByText("Pensó durante 3 s"))
    expect(screen.getByText("Miro la nota.")).toBeInTheDocument()

    fireEvent.click(screen.getByText("Pensó durante 1 s"))
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument()
    expect(document.querySelector("img")).toBeNull()
  })

  it("razonamiento en vivo: cerrado, muestra la última frase completa", async () => {
    render(
      <ChatThread
        chat={makeChat({
          busy: true,
          live: { text: "", reasoning: "Leo la nota. Ahora reviso el tít" },
        })}
        context={null}
      />,
    )
    expect(await screen.findByText("Leo la nota.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Leo la nota." })).toHaveAttribute(
      "aria-expanded",
      "false",
    )
  })

  it("llamadas a tools: completado con parámetros/resultado al abrir, error en destructive y ejecutando según busy", () => {
    const messages = [
      {
        role: "assistant",
        content: [
          {
            type: "tool-call",
            toolCallId: "ok-1",
            toolName: "buscar",
            input: { query: "x", limit: 5 },
          },
          {
            type: "tool-call",
            toolCallId: "err-1",
            toolName: "leer_nota",
            input: {},
          },
          {
            type: "tool-call",
            toolCallId: "pending-1",
            toolName: "pendiente",
            input: {},
          },
        ],
      },
      {
        role: "tool",
        content: [
          {
            type: "tool-result",
            toolCallId: "ok-1",
            toolName: "buscar",
            output: { type: "text", value: "ok" },
          },
          {
            type: "tool-result",
            toolCallId: "err-1",
            toolName: "leer_nota",
            output: { type: "error-text", value: "id inexistente" },
          },
        ],
      },
    ] as ModelMessage[]

    const { rerender } = render(
      <ChatThread chat={makeChat({ messages, busy: true })} context={null} />,
    )

    expect(screen.getByText("completado")).toBeInTheDocument()
    expect(screen.getByText("falló")).toHaveClass("text-destructive")
    expect(screen.getByText("ejecutando…")).toBeInTheDocument()
    expect(screen.queryByText("ok")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: /buscar/ }))
    expect(screen.getByText('query: "x" · limit: 5')).toBeInTheDocument()
    expect(screen.getByText("ok")).toBeInTheDocument()

    rerender(<ChatThread chat={makeChat({ messages, busy: false })} context={null} />)
    expect(screen.queryByText("ejecutando…")).toBeNull()
  })

  it("errores: traduce errores conocidos/genéricos, despliega detalle crudo y reintenta con contexto", () => {
    const retry = vi.fn()
    const ctx = { kind: "nota" as const, id: "n1", title: "Nota 1" }
    const cases: Array<[string, RegExp | string]> = [
      ['401 {"error":"invalid x-api-key"}', /key/],
      ["429 rate limit", /limitando/],
      ["TypeError: Failed to fetch", /conectar/],
      ["algo raro", "El Proveedor devolvió un error."],
    ]

    const { rerender } = render(
      <ChatThread chat={makeChat({ error: cases[0][0], retryable: true, retry })} context={ctx} />,
    )
    expect(screen.getByRole("alert")).toHaveTextContent(cases[0][1])
    expect(screen.queryByText(cases[0][0])).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Detalle" }))
    expect(screen.getByText(cases[0][0])).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }))
    expect(retry).toHaveBeenCalledWith(ctx)

    for (const [raw, expected] of cases.slice(1)) {
      rerender(<ChatThread chat={makeChat({ error: raw, retryable: false })} context={ctx} />)
      expect(screen.getByRole("alert")).toHaveTextContent(expected)
    }
  })

  it("turno cortado (limit/aborted) muestra estado info con Continuar y UndoTurn maneja deshacer normal y forzado", () => {
    const resume = vi.fn()
    const undo = vi.fn()
    const ctx = { kind: "notebook" as const, id: "nb1", title: "Bio" }

    const { rerender } = render(
      <ChatThread
        chat={makeChat({
          undoable: ["editar nota"],
          undo,
          last: { finish: "limit" },
          resume,
        })}
        context={ctx}
      />,
    )

    expect(screen.getByRole("status")).toHaveTextContent("Llegué al límite de pasos.")
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }))
    expect(resume).toHaveBeenCalledWith(ctx)

    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }))
    expect(undo).toHaveBeenCalledWith()

    rerender(
      <ChatThread
        chat={makeChat({
          undoable: ["editar nota"],
          blocked: ["Nota 1"],
          undo,
        })}
        context={ctx}
      />,
    )
    expect(screen.getByRole("alert")).toHaveTextContent("Nota 1")
    fireEvent.click(screen.getByRole("button", { name: "Deshacer igual" }))
    expect(undo).toHaveBeenCalledWith({ force: true })
  })
})
