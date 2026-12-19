import { act, renderHook } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useLayoutEffect, type ReactNode } from "react"
import { StreamedMock } from "@/agent/streamed-mock"
import { resetAgentChatForTest, useAgentChat } from "@/agent/use-agent-chat"
import { saveAgentSettings } from "@/core/agent/provider"

let mockModel: StreamedMock

vi.mock("@/core/agent/provider", async (orig) => ({
  ...(await orig<object>()),
  createModel: async () => mockModel,
}))

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
}
const say = (text: string) => ({
  content: [{ type: "text" as const, text }],
  finishReason: { unified: "stop" as const, raw: undefined },
  usage,
  warnings: [],
})

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
)

beforeEach(() => {
  localStorage.clear()
  resetAgentChatForTest()
  saveAgentSettings({
    providers: [
      { id: "p", kind: "anthropic", name: "A", apiKey: "k", models: [{ id: "m", visible: true }] },
    ],
    active: { providerId: "p", modelId: "m" },
  })
  mockModel = new StreamedMock({ doGenerate: [say("listo")] })
})

afterEach(() => {
  resetAgentChatForTest()
})

test("el hilo sobrevive al desmontar y volver a montar el hook (singleton fuera de React)", async () => {
  const first = renderHook(() => useAgentChat(), { wrapper })
  await act(() => first.result.current.send("hola", null))
  const id = first.result.current.chatId
  first.unmount()

  const second = renderHook(() => useAgentChat(), { wrapper })
  expect(second.result.current.chatId).toBe(id)
  expect(second.result.current.messages).toHaveLength(2)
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
    resetAgentChatForTest()
  })

  test("el primer commit ya muestra el hilo del enlace y navegar no muestra el anterior", () => {
    const commits: string[] = []
    const { rerender } = renderHook(
      ({ id }) => {
        const chat = useAgentChat(id)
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
    const { result, rerender } = renderHook(({ id }) => useAgentChat(id), {
      wrapper,
      initialProps: { id: "ausente" },
    })
    expect(result.current.chatId).toBe("reciente")
    rerender({ id: "reciente" })
    act(() => result.current.remove("reciente"))
    expect(result.current.chatId).toBe("guardado")
    expect(result.current.messages[0]).toMatchObject({ content: "Hilo del enlace" })
  })

  test("una navegación externa no interrumpe el turno en curso", async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    mockModel = new StreamedMock({
      doGenerate: async () => {
        await gate
        return say("listo")
      },
    })

    const { result, rerender } = renderHook(({ id }) => useAgentChat(id), {
      wrapper,
      initialProps: { id: "guardado" },
    })
    let sending!: Promise<void>
    act(() => {
      sending = result.current.send("en curso", null)
    })
    expect(result.current.busy).toBe(true)
    rerender({ id: "reciente" })
    expect(result.current.chatId).toBe("guardado")

    release()
    await act(() => sending)
    expect(result.current.busy).toBe(false)
    expect(result.current.chatId).toBe("guardado")
  })
})
