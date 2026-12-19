import { StreamedMock } from "@/agent/streamed-mock"
import { AgentChat, THINKING_BUDGET, thinkingMs } from "@/core/agent/agent-chat"
import { localStore } from "@/core/store/local-store"
import { agentTools } from "@/agent/tools"

const store = localStore()
let chats: AgentChat[] = []

beforeEach(() => {
  localStorage.clear()
  chats = []
})

afterEach(() => {
  for (const c of chats) c.dispose()
})

function makeChat(model: StreamedMock) {
  const chat = new AgentChat({ store, tools: agentTools, resolveModel: () => model })
  chats.push(chat)
  return chat
}

const think = (text: string) => ({ type: "reasoning" as const, text })
const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 20, text: 5, reasoning: 15 },
}
const stop = { unified: "stop" as const, raw: undefined }
const say = (text: string) => ({
  content: [{ type: "text" as const, text }],
  finishReason: stop,
  usage,
  warnings: [],
})

test("el turno guarda la parte reasoning con su duración y cuenta sus tokens", async () => {
  const model = new StreamedMock({
    doGenerate: [
      {
        content: [think("Primero miro la nota."), { type: "text", text: "Listo." }],
        finishReason: stop,
        usage,
        warnings: [],
      },
    ],
  })
  const chat = makeChat(model)
  await chat.send("hola", null)

  const snap = chat.getSnapshot()
  const part = snap.messages.flatMap((m) =>
    m.role === "assistant" && typeof m.content !== "string" ? m.content : [],
  )[0]
  expect(part).toMatchObject({ type: "reasoning", text: "Primero miro la nota." })
  expect(thinkingMs(part as never)).toBeTypeOf("number")
  expect(snap.last?.usage).toEqual({ input: 10, output: 20, reasoning: 15 })
})

test("el historial reenviado no lleva reasoning de turnos anteriores", async () => {
  const model = new StreamedMock({
    doGenerate: [
      {
        content: [think("pienso"), { type: "text", text: "respuesta" }],
        finishReason: stop,
        usage,
        warnings: [],
      },
      say("ok"),
    ],
  })
  const chat = makeChat(model)
  await chat.send("a", null)
  await chat.send("b", null)

  const prompt = JSON.stringify(model.doGenerateCalls[1].prompt)
  expect(prompt).toContain("respuesta")
  expect(prompt).not.toContain("pienso")
})

test("dentro del loop de tools el SDK devuelve el reasoning del paso al modelo", async () => {
  const model = new StreamedMock({
    doGenerate: [
      {
        content: [
          think("Necesito el resumen."),
          { type: "tool-call", toolCallId: "c1", toolName: "get_overview", input: "{}" },
        ],
        finishReason: { unified: "tool-calls", raw: undefined },
        usage,
        warnings: [],
      },
      say("ok"),
    ],
  })
  const chat = makeChat(model)
  await chat.send("hola", null)
  expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain("Necesito el resumen.")
})

test("pide extended thinking solo a Anthropic con modelo que lo soporta", async () => {
  const run = async (provider: string, modelId: string) => {
    const model = new StreamedMock({ provider, modelId, doGenerate: [say("ok")] })
    const chat = makeChat(model)
    await chat.send("hola", null)
    return model.doGenerateCalls[0].providerOptions
  }
  expect(await run("anthropic.messages", "claude-sonnet-4-5")).toEqual({
    anthropic: { thinking: { type: "enabled", budgetTokens: THINKING_BUDGET } },
  })
  expect(await run("anthropic.messages", "claude-3-5-haiku-latest")).toBeUndefined()
  expect(await run("openrouter.chat", "x/y")).toBeUndefined()
})

test("el texto del paso se transmite por live antes de que cierre el turno", async () => {
  const model = new StreamedMock({ doGenerate: [say("Hola mundo")] })
  const seen: string[] = []
  const chat = makeChat(model)
  chat.subscribe(() => {
    const text = chat.getSnapshot().live.text
    if (text) seen.push(text)
  })
  await chat.send("hola", null)
  expect(seen).toEqual(["Hola mundo"])
  expect(chat.getSnapshot().last?.text).toBe("Hola mundo")
})
