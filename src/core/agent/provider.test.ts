import {
  APPROVAL_LEVELS,
  MAX_VISIBLE,
  decodeModelKey,
  discoverModels,
  encodeModelKey,
  ollamaWindow,
  parseAgentSettings,
  parseApprovalLevel,
  resolveActive,
  setActiveModel,
  setSkillModel,
  visibleModels,
  withProvider,
  withoutProvider,
  type AgentSettings,
  type ProviderConfig,
} from "@/core/agent/provider"

const prov = (over: Partial<ProviderConfig> = {}): ProviderConfig => ({
  id: "p1",
  kind: "anthropic",
  name: "Anthropic",
  apiKey: "k",
  models: [{ id: "a", visible: true }],
  ...over,
})
const json = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
    }),
  )

test("parseAgentSettings: vacío o corrupto = sin Proveedores", () => {
  expect(parseAgentSettings(null)).toEqual({ providers: [], active: null })
  expect(parseAgentSettings("{x")).toEqual({ providers: [], active: null })
})

test("parseAgentSettings: forma inválida = sin Proveedores", () => {
  const empty = { providers: [], active: null }
  for (const bad of [
    '{"providers":"x"}',
    '{"providers":[null]}',
    '{"providers":[{"id":"p"}]}',
    '{"providers":[{"id":"p","kind":"anthropic","name":"A","apiKey":"k","models":"x"}]}',
    '{"kind":"anthropic","apiKey":"k","model":"m"}',
  ])
    expect(parseAgentSettings(bad)).toEqual(empty)
})

test("parseAgentSettings: acepta settings válidos", () => {
  const s = { providers: [prov()], active: { providerId: "p1", modelId: "a" } }
  expect(parseAgentSettings(JSON.stringify(s))).toEqual(s)
})

test("discoverModels: Anthropic pega a /v1/models con sus headers y una sola llamada", async () => {
  const f = vi.fn(() => json({ data: [{ id: "x" }, { id: "y" }] }))
  expect(await discoverModels(prov(), [], f as never)).toEqual([
    { id: "x", visible: true },
    { id: "y", visible: true },
  ])
  expect(f).toHaveBeenCalledTimes(1)
  const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
  expect(url).toBe("https://api.anthropic.com/v1/models?limit=1000")
  expect(init.headers).toMatchObject({ "x-api-key": "k" })
})

test("discoverModels: compatible genérico usa baseUrl/models, key opcional y sin llamadas extra", async () => {
  const f = vi.fn(() => json({ data: [{ id: "gpt-4o" }] }))
  const p = prov({
    kind: "openai-compatible",
    preset: "openai",
    baseUrl: "https://api.openai.com/v1/",
    apiKey: "",
  })
  expect(await discoverModels(p, [], f as never)).toEqual([{ id: "gpt-4o", visible: true }])
  expect(f).toHaveBeenCalledTimes(1)
  const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
  expect(url).toBe("https://api.openai.com/v1/models")
  expect(init.headers).not.toHaveProperty("Authorization")
})

test("discoverModels: OpenRouter extrae info y capacidades en un único GET /models", async () => {
  const f = vi.fn(() =>
    json({
      data: [
        {
          id: "a/vision",
          created: 1700000000,
          context_length: 128000,
          pricing: { prompt: "0.000003", completion: "0.000015" },
          supported_parameters: ["tools", "max_tokens"],
          architecture: { input_modalities: ["text", "image"] },
        },
        {
          id: "b/plain",
          supported_parameters: ["max_tokens"],
          architecture: { input_modalities: ["text"] },
        },
        {
          id: "c/auto",
          pricing: { prompt: "-1", completion: "-1" },
        },
      ],
    }),
  )
  const models = await discoverModels(prov({ kind: "openrouter" }), [], f as never)
  expect(f).toHaveBeenCalledTimes(1)
  expect(models[0]).toMatchObject({
    id: "a/vision",
    visible: true,
    caps: { tools: true, vision: true },
    info: { created: 1700000000, context: 128000 },
  })
  expect(models[0].info?.price?.map((p) => +p.toFixed(4))).toEqual([3, 15])
  expect(models[1]).toEqual({
    id: "b/plain",
    visible: true,
    caps: { tools: false, vision: false },
  })
  expect(models[2]).toEqual({ id: "c/auto", visible: true })
})

test("discoverModels: Anthropic extrae created_at y max_input_tokens", async () => {
  const f = vi.fn(() =>
    json({ data: [{ id: "a", created_at: "2025-05-22T00:00:00Z", max_input_tokens: 200000 }] }),
  )
  expect(await discoverModels(prov(), [], f as never)).toEqual([
    { id: "a", visible: true, info: { created: 1747872000, context: 200000 } },
  ])
})

test("discoverModels: Ollama ignora created y consulta POST /api/show best-effort por modelo", async () => {
  const f = vi.fn((url: string, init?: RequestInit) => {
    if (url === "http://localhost:11434/v1/models") {
      return json({
        data: [
          { id: "llava", created: 1700000000 },
          { id: "qwen", created: 1700000000 },
          { id: "missing-show" },
        ],
      })
    }
    const { model } = JSON.parse(String(init?.body))
    if (model === "missing-show") return json({ error: "nope" }, 404)
    return json({
      capabilities: model === "llava" ? ["completion", "vision"] : ["completion", "tools"],
    })
  })
  const p = prov({
    kind: "openai-compatible",
    preset: "ollama",
    baseUrl: "http://localhost:11434/v1",
    apiKey: "",
  })
  const models = await discoverModels(p, [], f as never)
  expect(models).toEqual([
    { id: "llava", visible: true, caps: { tools: false, vision: true } },
    { id: "qwen", visible: true, caps: { tools: true, vision: false } },
    { id: "missing-show", visible: true },
  ])
  const showCall = f.mock.calls.find(([u]) => u === "http://localhost:11434/api/show")
  expect(showCall?.[1]?.method).toBe("POST")
})

test("discoverModels: LM Studio consulta GET /api/v0/models best-effort para visión y tool_use", async () => {
  const f = vi.fn((url: string) => {
    if (url === "http://localhost:1234/v1/models") {
      return json({ data: [{ id: "qwen-vl" }, { id: "gemma" }, { id: "viejo" }] })
    }
    return json({
      data: [
        { id: "qwen-vl", type: "vlm", capabilities: ["tool_use"] },
        { id: "gemma", type: "llm", capabilities: [] },
        { id: "viejo", type: "llm" },
      ],
    })
  })
  const p = prov({
    kind: "openai-compatible",
    preset: "lmstudio",
    baseUrl: "http://localhost:1234/v1",
    apiKey: "",
  })
  expect(await discoverModels(p, [], f as never)).toEqual([
    { id: "qwen-vl", visible: true, caps: { tools: true, vision: true } },
    { id: "gemma", visible: true, caps: { tools: false, vision: false } },
    { id: "viejo", visible: true, caps: { vision: false } },
  ])
  expect(f.mock.calls[1][0]).toBe("http://localhost:1234/api/v0/models")
})

test("discoverModels: falla de capacidades en LM Studio no rompe el descubrimiento", async () => {
  const f = vi.fn((url: string) => {
    if (url.endsWith("/v1/models")) return json({ data: [{ id: "gemma" }] })
    return Promise.reject(new Error("CORS"))
  })
  const p = prov({
    kind: "openai-compatible",
    preset: "lmstudio",
    baseUrl: "http://localhost:1234/v1",
    apiKey: "",
  })
  expect(await discoverModels(p, [], f as never)).toEqual([{ id: "gemma", visible: true }])
})

test("discoverModels: hasta MAX_VISIBLE visibles; conserva visibilidad y metadata previas", async () => {
  const ids = Array.from({ length: MAX_VISIBLE + 5 }, (_, i) => `m${i}`)
  const f = vi.fn(() => json({ data: ids.map((id) => ({ id })) }))
  const first = await discoverModels(prov(), [], f as never)
  expect(first.filter((m) => m.visible)).toHaveLength(MAX_VISIBLE)

  const again = await discoverModels(
    prov(),
    [{ id: "m0", visible: false, caps: { vision: true }, info: { context: 64000 } }],
    f as never,
  )
  expect(again.find((m) => m.id === "m0")).toEqual({
    id: "m0",
    visible: false,
    caps: { vision: true },
    info: { context: 64000 },
  })
})

test("discoverModels: trunca el body del error y propaga fallos crudos", async () => {
  const err = await discoverModels(prov(), [], (() => json("x".repeat(5000), 500)) as never).catch(
    (e: Error) => e,
  )
  expect((err as Error).message.length).toBeLessThan(400)
  await expect(discoverModels(prov(), [], (() => json("bad key", 401)) as never)).rejects.toThrow(
    "401 bad key",
  )
  await expect(
    discoverModels(prov(), [], (() => Promise.reject(new TypeError("Failed to fetch"))) as never),
  ).rejects.toThrow("Failed to fetch")
})

test.each([
  ["JSON inválido", "<html>"],
  ["sin lista de modelos", { data: {} }],
  ["modelo nulo", { data: [null] }],
  ["id no textual", { data: [{ id: 42 }] }],
  ["id vacío", { data: [{ id: " " }] }],
])("discoverModels: rechaza una respuesta 200 con %s", async (_, body) => {
  await expect(discoverModels(prov(), [], () => json(body))).rejects.toThrow(
    "Respuesta inesperada de /models",
  )
})

test("visibleModels junta los visibles de todos los Proveedores", () => {
  const s: AgentSettings = {
    providers: [
      prov(),
      prov({
        id: "p2",
        kind: "openrouter",
        models: [
          { id: "b", visible: true },
          { id: "c", visible: false },
        ],
      }),
    ],
    active: null,
  }
  expect(visibleModels(s).map((m) => `${m.provider.id}:${m.id}`)).toEqual(["p1:a", "p2:b"])
})

test("resolveActive: el elegido; si ya no es visible, el primero visible; sin nada, null", () => {
  const s: AgentSettings = {
    providers: [prov(), prov({ id: "p2", models: [{ id: "b", visible: true }] })],
    active: { providerId: "p2", modelId: "b" },
  }
  expect(resolveActive(s)).toMatchObject({
    modelId: "b",
    provider: { id: "p2" },
  })
  expect(resolveActive({ ...s, active: { providerId: "zz", modelId: "b" } })?.modelId).toBe("a")
  expect(resolveActive({ providers: [], active: null })).toBeNull()
})

test("withoutProvider: borrar el Proveedor activo suelta el modelo activo", () => {
  const s: AgentSettings = {
    providers: [prov()],
    active: { providerId: "p1", modelId: "a" },
  }
  expect(withoutProvider(s, "p1")).toEqual({ providers: [], active: null })
  expect(resolveActive(withoutProvider(s, "p1"))).toBeNull()
})

test("withProvider: preserva skillModel al agregar o actualizar un Proveedor", () => {
  const skillModel = { providerId: "p1", modelId: "a" }
  const s: AgentSettings = {
    providers: [prov()],
    active: { providerId: "p1", modelId: "a" },
    skillModel,
  }
  const p2 = prov({ id: "p2", models: [{ id: "b", visible: true }] })
  expect(withProvider(s, p2).skillModel).toEqual(skillModel)
  const p1Updated = prov({ name: "Anthropic 2" })
  expect(withProvider(s, p1Updated).skillModel).toEqual(skillModel)
})

test("withoutProvider: limpia skillModel solo si pertenecía al Proveedor borrado", () => {
  const p1 = prov({ id: "p1", models: [{ id: "a", visible: true }] })
  const p2 = prov({ id: "p2", models: [{ id: "b", visible: true }] })
  const same: AgentSettings = {
    providers: [p1, p2],
    active: { providerId: "p2", modelId: "b" },
    skillModel: { providerId: "p1", modelId: "a" },
  }
  expect(withoutProvider(same, "p1")).toEqual({
    providers: [p2],
    active: { providerId: "p2", modelId: "b" },
    skillModel: null,
  })
  const other: AgentSettings = {
    providers: [p1, p2],
    active: { providerId: "p1", modelId: "a" },
    skillModel: { providerId: "p2", modelId: "b" },
  }
  expect(withoutProvider(other, "p1")).toEqual({
    providers: [p2],
    active: null,
    skillModel: { providerId: "p2", modelId: "b" },
  })
})

test("setActiveModel y setSkillModel actualizan sin pisar el resto de AgentSettings", () => {
  const s: AgentSettings = {
    providers: [prov(), prov({ id: "p2", models: [{ id: "b", visible: true }] })],
    active: { providerId: "p1", modelId: "a" },
    skillModel: { providerId: "p2", modelId: "b" },
  }
  expect(setActiveModel(s, { providerId: "p2", modelId: "b" })).toEqual({
    ...s,
    active: { providerId: "p2", modelId: "b" },
  })
  expect(setSkillModel(s, null)).toEqual({
    ...s,
    skillModel: null,
  })
})

test("encodeModelKey / decodeModelKey: round-trip incluso con ':' y '::' en modelId", () => {
  const cases = [
    { providerId: "p1", modelId: "claude-sonnet-4-5" },
    { providerId: "ollama-1", modelId: "qwen2.5:7b" },
    { providerId: "or-1", modelId: "provider::model:free" },
    { providerId: "p1", modelId: "line1\nline2" },
  ]
  for (const m of cases) {
    const key = encodeModelKey(m)
    expect(key).toBe(`${m.providerId}\n${m.modelId}`)
    expect(decodeModelKey(key)).toEqual(m)
  }
  expect(decodeModelKey("")).toBeNull()
  expect(decodeModelKey("chat")).toBeNull()
  expect(decodeModelKey("\nmodel")).toBeNull()
  expect(decodeModelKey("p1\n")).toBeNull()
})

test("APPROVAL_LEVELS incluye desc y parseApprovalLevel cae a 'ask'", () => {
  expect(APPROVAL_LEVELS.map((l) => l.id)).toEqual(["ask", "skip"])
  for (const l of APPROVAL_LEVELS) expect(l.desc.length).toBeGreaterThan(0)
  expect(parseApprovalLevel("ask")).toBe("ask")
  expect(parseApprovalLevel("skip")).toBe("skip")
  expect(parseApprovalLevel(null)).toBe("ask")
  expect(parseApprovalLevel("invalid")).toBe("ask")
})

test("ollamaWindow: num_ctx de /api/ps (no el máximo de /api/show); sin dato o falla = undefined", async () => {
  const ollama = prov({
    kind: "openai-compatible",
    preset: "ollama",
    baseUrl: "http://localhost:11434/v1",
  })
  const ps = vi.fn(() => json({ models: [{ model: "nemo:4b", context_length: 4096 }] }))
  expect(await ollamaWindow(ollama, "nemo:4b", ps as unknown as typeof fetch)).toBe(4096)
  expect(ps).toHaveBeenCalledWith("http://localhost:11434/api/ps", undefined)
  expect(await ollamaWindow(ollama, "otro", ps as unknown as typeof fetch)).toBeUndefined()
  const down = vi.fn(() => Promise.reject(new TypeError("Failed to fetch")))
  expect(await ollamaWindow(ollama, "nemo:4b", down as unknown as typeof fetch)).toBeUndefined()
  expect(
    await ollamaWindow(
      prov({ kind: "openai-compatible", preset: "lmstudio", baseUrl: "http://x" }),
      "m",
      ps as unknown as typeof fetch,
    ),
  ).toBeUndefined()
})
