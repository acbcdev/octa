import { useMemo } from "react"
import type { LanguageModel } from "ai"
import { setStored, useStored } from "@/core/lib/hooks/use-stored"

// Proveedores del Agente: por dispositivo, en localStorage (ADR 0027). Varios a la vez; cada uno
// guarda su lista de modelos con visibilidad. `ModelEntry` es el punto de extensión de metadata
// por modelo (ej. capacidades).
export type ProviderKind = "anthropic" | "openrouter" | "openai-compatible"
// Capacidades por modelo, best-effort. `undefined` = desconocido = capaz: solo `false` muestra
// badge, y ningún badge bloquea nada.
export type Caps = { tools?: boolean; vision?: boolean }
// Metadata que /models ya trae, best-effort: `created` = unix s, `price` = USD por 1M tokens [in, out].
export type Info = { created?: number; context?: number; price?: [number, number] }
export type ModelEntry = { id: string; visible: boolean; caps?: Caps; info?: Info }
type RemoteModel = { id: string; info?: Info; caps?: Caps }
export type ProviderConfig = {
  id: string
  kind: ProviderKind
  name: string
  apiKey: string // vacío solo en compatible (ej. Ollama)
  baseUrl?: string // solo compatible
  preset?: string // ícono/etiqueta del preset (ollama, lmstudio, openai, gemini, vercel)
  models: ModelEntry[]
}
export type ActiveModel = { providerId: string; modelId: string }
export type AgentSettings = {
  providers: ProviderConfig[]
  active: ActiveModel | null
  skillModel?: ActiveModel | null // Habilidades inline; sin él usan el activo del chat
}

export const PROVIDER_KEY = "bita-agent-provider"
export const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-4-5"
export const MAX_VISIBLE = 30

export const OPENROUTER_URL = "https://openrouter.ai/api/v1"
export const PRESETS = [
  {
    key: "ollama",
    name: "Ollama",
    baseUrl: "http://localhost:11434/v1",
    local: true,
  },
  {
    key: "lmstudio",
    name: "LM Studio",
    baseUrl: "http://localhost:1234/v1",
    local: true,
  },
  {
    key: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    local: false,
  },
  {
    key: "gemini",
    name: "Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    local: false,
  },
  {
    key: "vercel",
    name: "Vercel AI Gateway",
    baseUrl: "https://ai-gateway.vercel.sh/v1",
    local: false,
  },
] as const

const EMPTY: AgentSettings = { providers: [], active: null }

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null

function validProvider(p: unknown): boolean {
  return (
    isObj(p) &&
    typeof p.id === "string" &&
    typeof p.kind === "string" &&
    typeof p.apiKey === "string" &&
    Array.isArray(p.models) &&
    p.models.every((m) => isObj(m) && typeof m.id === "string" && typeof m.visible === "boolean")
  )
}

export function parseAgentSettings(stored: string | null): AgentSettings {
  try {
    const raw = JSON.parse(stored ?? "null")
    if (Array.isArray(raw?.providers) && raw.providers.every(validProvider)) return raw
  } catch {
    // corrupto: se trata como sin configurar
  }
  return EMPTY
}

export function saveAgentSettings(settings: AgentSettings) {
  setStored(PROVIDER_KEY, settings.providers.length ? JSON.stringify(settings) : null)
}

// Proveedores configurados en este dispositivo + el modelo activo (null = nada visible → empty
// state del Agente).
export function useAgentSettings() {
  const raw = useStored(PROVIDER_KEY)
  return useMemo(() => {
    const settings = parseAgentSettings(raw)
    return { settings, active: resolveActive(settings) }
  }, [raw])
}

// Nivel de aprobación: cuánto pregunta el Agente. Por dispositivo (localStorage), como el Proveedor.
export type ApprovalLevel = "ask" | "skip"

export const APPROVAL_LEVELS: { id: ApprovalLevel; name: string; desc: string }[] = [
  {
    id: "ask",
    name: "Preguntar siempre",
    desc: "Cada cambio pasa por una Propuesta que aprobás vos.",
  },
  {
    id: "skip",
    name: "Omitir aprobaciones",
    desc: "Aplica todo sin preguntar, salvo los borrados. Solo si confiás en el modelo.",
  },
]

export const APPROVAL_KEY = "bita-agent-approval"

export function parseApprovalLevel(raw: string | null): ApprovalLevel {
  return APPROVAL_LEVELS.some((l) => l.id === raw) ? (raw as ApprovalLevel) : "ask"
}

export function saveApprovalLevel(level: ApprovalLevel) {
  setStored(APPROVAL_KEY, level)
}

export function useApprovalLevel(): ApprovalLevel {
  return parseApprovalLevel(useStored(APPROVAL_KEY))
}

export type VisibleModel = ModelEntry & { provider: ProviderConfig }

export function visibleModels(s: AgentSettings): VisibleModel[] {
  return s.providers.flatMap((provider) =>
    provider.models.filter((m) => m.visible).map((m) => ({ ...m, provider })),
  )
}

// Modelo activo (Proveedor, id) por dispositivo. Si el elegido ya no existe/visible cae al primero
// visible; sin ninguno → null (empty state del Agente).
export function resolveActive(
  s: AgentSettings,
): { provider: ProviderConfig; modelId: string } | null {
  const all = visibleModels(s)
  const hit =
    all.find((m) => m.provider.id === s.active?.providerId && m.id === s.active.modelId) ?? all[0]
  return hit ? { provider: hit.provider, modelId: hit.id } : null
}

// Modelo de las Habilidades: el elegido aparte si sigue visible, si no el del chat.
export function resolveSkillModel(s: AgentSettings) {
  const hit = visibleModels(s).find(
    (m) => m.provider.id === s.skillModel?.providerId && m.id === s.skillModel.modelId,
  )
  return hit ? { provider: hit.provider, modelId: hit.id } : resolveActive(s)
}

export function withoutProvider(s: AgentSettings, id: string): AgentSettings {
  return {
    ...s,
    providers: s.providers.filter((p) => p.id !== id),
    active: s.active?.providerId === id ? null : s.active,
    ...(s.skillModel?.providerId === id && { skillModel: null }),
  }
}

// Inserta o reemplaza un Proveedor; si no había modelo activo elige su primer visible.
export function withProvider(s: AgentSettings, p: ProviderConfig): AgentSettings {
  const providers = s.providers.some((x) => x.id === p.id)
    ? s.providers.map((x) => (x.id === p.id ? p : x))
    : [...s.providers, p]
  const first = p.models.find((m) => m.visible)
  const active = s.active ?? (first ? { providerId: p.id, modelId: first.id } : null)
  return { ...s, providers, active }
}

export function setActiveModel(s: AgentSettings, active: ActiveModel | null): AgentSettings {
  return { ...s, active }
}

export function setSkillModel(s: AgentSettings, skillModel: ActiveModel | null): AgentSettings {
  return { ...s, skillModel }
}

// Clave canónica "<providerId>\n<modelId>" para selects/pickers; el id del modelo puede traer `:` o `::`.
export function encodeModelKey(m: ActiveModel): string {
  return `${m.providerId}\n${m.modelId}`
}

export function decodeModelKey(raw: string): ActiveModel | null {
  const i = raw.indexOf("\n")
  if (i <= 0 || i === raw.length - 1) return null
  return { providerId: raw.slice(0, i), modelId: raw.slice(i + 1) }
}

// Mantiene la visibilidad ya elegida; los nuevos quedan visibles hasta llenar MAX_VISIBLE.
function mergeModels(
  prev: ModelEntry[],
  remote: RemoteModel[],
  caps: Record<string, Caps> = {},
): ModelEntry[] {
  const seen = new Map(prev.map((m) => [m.id, m]))
  let visible = remote.filter((r) => seen.get(r.id)?.visible).length
  return remote.map(({ id, info: fresh, caps: inlineCaps }) => {
    const known = seen.get(id)
    const c = caps[id] ?? inlineCaps ?? known?.caps
    const info = fresh ?? known?.info
    const extra = { ...(c && { caps: c }), ...(info && { info }) }
    if (known) return { id, visible: known.visible, ...extra }
    const show = visible < MAX_VISIBLE
    if (show) visible++
    return { id, visible: show, ...extra }
  })
}

function modelsRequest(c: ProviderConfig): [string, Record<string, string>] {
  if (c.kind === "anthropic")
    return [
      "https://api.anthropic.com/v1/models?limit=1000",
      {
        "x-api-key": c.apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
    ]
  const base = c.kind === "openrouter" ? OPENROUTER_URL : (c.baseUrl ?? "").replace(/\/+$/, "")
  return [`${base}/models`, c.apiKey ? { Authorization: `Bearer ${c.apiKey}` } : {}]
}

const num = (x: unknown) => {
  if (typeof x !== "number" && (typeof x !== "string" || !x.trim())) return undefined
  const v = Number(x)
  return Number.isFinite(v) && v >= 0 ? v : undefined
}

// Cada API usa sus nombres: OpenAI/OpenRouter `created`, Anthropic `created_at`; contexto en
// `context_length` (OpenRouter) o `max_input_tokens` (Anthropic); precios por token (OpenRouter).
// Ollama: `created` es la fecha del archivo local, no del lanzamiento → se ignora.
function parseInfo(m: Record<string, unknown>, dated: boolean): Info | undefined {
  const info: Info = {}
  const createdAt = typeof m.created_at === "string" ? Date.parse(m.created_at) / 1000 : undefined
  const created = dated ? (num(m.created) ?? num(createdAt)) : undefined
  const context = num(m.context_length) ?? num(m.max_input_tokens)
  const pricing = isObj(m.pricing) ? m.pricing : undefined
  const [pIn, pOut] = [num(pricing?.prompt), num(pricing?.completion)]
  if (created != null) info.created = created
  if (context != null) info.context = context
  if (pIn != null && pOut != null) info.price = [pIn * 1e6, pOut * 1e6]
  return Object.keys(info).length ? info : undefined
}

// OpenRouter: cada modelo de GET /models ya trae `supported_parameters` (incluye "tools") y
// `architecture.input_modalities` (incluye "image"). Si falta uno, ese dato queda desconocido.
function parseOpenRouterCaps(m: Record<string, unknown>): Caps | undefined {
  const caps: Caps = {}
  if (Array.isArray(m.supported_parameters)) caps.tools = m.supported_parameters.includes("tools")
  const arch = isObj(m.architecture) ? m.architecture : undefined
  if (Array.isArray(arch?.input_modalities)) caps.vision = arch.input_modalities.includes("image")
  return Object.keys(caps).length ? caps : undefined
}

// "Probar conexión": GET /models. Falla con el error crudo (status + body, o el de red/CORS).
async function fetchModels(c: ProviderConfig, f: typeof fetch): Promise<RemoteModel[]> {
  const [url, headers] = modelsRequest(c)
  const res = await f(url, { headers })
  const text = await res.text()
  if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 300)}`)
  let payload: unknown
  try {
    payload = JSON.parse(text)
  } catch (cause) {
    throw new Error("Respuesta inesperada de /models", { cause })
  }
  if (!isObj(payload) || !Array.isArray(payload.data))
    throw new Error("Respuesta inesperada de /models")
  return payload.data.map((m: unknown) => {
    if (!isObj(m) || typeof m.id !== "string" || !m.id.trim())
      throw new Error("Respuesta inesperada de /models")
    const info = parseInfo(m, c.preset !== "ollama")
    const caps = c.kind === "openrouter" ? parseOpenRouterCaps(m) : undefined
    return { id: m.id, ...(info && { info }), ...(caps && { caps }) }
  })
}

async function getJson(f: typeof fetch, url: string, init?: RequestInit) {
  const res = await f(url, init)
  if (!res.ok) throw new Error(String(res.status))
  return res.json()
}

// Cada respuesta trae una lista distinta y corta; no hace falta indexarla para dos búsquedas.
function ollamaCaps(capabilities: unknown[]): Caps {
  return { tools: capabilities.includes("tools"), vision: capabilities.includes("vision") }
}

// Ollama: POST /api/show por modelo → `capabilities: ["completion", "tools", "vision", ...]`.
async function ollama(base: string, ids: string[], f: typeof fetch) {
  const out: Record<string, Caps> = {}
  await Promise.all(
    ids.map(async (id) => {
      try {
        const { capabilities } = await getJson(f, `${base}/api/show`, {
          method: "POST",
          body: JSON.stringify({ model: id }),
        })
        if (Array.isArray(capabilities)) out[id] = ollamaCaps(capabilities)
      } catch {
        // desconocido
      }
    }),
  )
  return out
}

// LM Studio: GET /api/v0/models → `type: "vlm"` = visión; `capabilities: ["tool_use"]` si la
// versión lo trae (si no, tools queda desconocido).
async function lmstudio(base: string, f: typeof fetch) {
  const out: Record<string, Caps> = {}
  const { data } = await getJson(f, `${base}/api/v0/models`)
  for (const m of data as {
    id: string
    type?: string
    capabilities?: string[]
  }[]) {
    out[m.id] = { vision: m.type === "vlm" }
    if (Array.isArray(m.capabilities)) out[m.id].tools = m.capabilities.includes("tool_use")
  }
  return out
}

// Nunca tira: cualquier falla (CORS, red, formato) = sin datos = todo capaz.
async function fetchCapabilities(
  c: ProviderConfig,
  ids: string[],
  f: typeof fetch,
): Promise<Record<string, Caps>> {
  try {
    if (c.kind !== "openai-compatible" || !c.baseUrl) return {}
    const origin = new URL(c.baseUrl).origin
    if (c.preset === "ollama") return await ollama(origin, ids, f)
    if (c.preset === "lmstudio") return await lmstudio(origin, f)
  } catch {
    // best-effort
  }
  return {}
}

// Descubre modelos del Proveedor en una sola llamada a /models (+ capacidades locales best-effort
// en Ollama/LM Studio) y mezcla visibilidad/metadata con los modelos previos.
export async function discoverModels(
  config: ProviderConfig,
  prevModels: ModelEntry[] = [],
  f: typeof fetch = globalThis.fetch,
): Promise<ModelEntry[]> {
  const remote = await fetchModels(config, f)
  const caps = await fetchCapabilities(
    config,
    remote.map((r) => r.id),
    f,
  )
  return mergeModels(prevModels, remote, caps)
}

// Ventana REAL de Ollama: `/api/ps` da el `context_length` con que se cargó el modelo (num_ctx,
// p. ej. 4096). `/api/show` da el máximo entrenado (262k) y mentiría: lo que pasa num_ctx se
// trunca en silencio. Solo existe con el modelo cargado → consultar tras un turno. Nunca tira.
export async function ollamaWindow(
  c: ProviderConfig,
  modelId: string,
  f: typeof fetch = fetch,
): Promise<number | undefined> {
  if (c.preset !== "ollama" || !c.baseUrl) return undefined
  try {
    const { models } = await getJson(f, `${new URL(c.baseUrl).origin}/api/ps`)
    const n = (models as { model: string; context_length?: number }[]).find(
      (m) => m.model === modelId,
    )?.context_length
    return typeof n === "number" && n > 0 ? n : undefined
  } catch {
    return undefined
  }
}

// El SDK del Proveedor baja recién acá (import()), no con el bundle principal.
export async function createModel(c: ProviderConfig, modelId: string): Promise<LanguageModel> {
  if (c.kind === "anthropic") {
    const { createAnthropic } = await import("@ai-sdk/anthropic")
    return createAnthropic({
      apiKey: c.apiKey,
      // Anthropic exige este header para llamadas directas desde el browser (BYOK, ADR 0027).
      headers: { "anthropic-dangerous-direct-browser-access": "true" },
    })(modelId)
  }
  const { createOpenAICompatible } = await import("@ai-sdk/openai-compatible")
  return createOpenAICompatible({
    name: c.kind === "openrouter" ? "openrouter" : (c.preset ?? "openai-compatible"),
    baseURL: c.kind === "openrouter" ? OPENROUTER_URL : (c.baseUrl ?? ""),
    apiKey: c.apiKey || undefined,
    // Sin esto el stream no trae `usage` y el anillo de contexto queda en 0.
    includeUsage: true,
  })(modelId)
}
