import { useState } from "react"
import { Check, Copy, Eye, Loader2, Plus, Wrench } from "lucide-react"
import { Button } from "@/core/ui/button"
import { Input } from "@/core/ui/input"
import { cn } from "@/core/lib/utils"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import {
  DEFAULT_ANTHROPIC_MODEL,
  PRESETS,
  discoverModels,
  saveAgentSettings,
  useAgentSettings,
  withProvider,
  withoutProvider,
  type ProviderConfig,
  type ProviderKind,
} from "@/core/agent/provider"
import { ProviderIcon } from "@/agent/provider-icon"
import { ProviderModels } from "@/agent/provider-models"

const KINDS: { kind: ProviderKind; name: string; desc: string }[] = [
  { kind: "anthropic", name: "Anthropic", desc: "Claude directo, con tu API key." },
  {
    kind: "openrouter",
    name: "OpenRouter",
    desc: "Una sola key para modelos de varios proveedores.",
  },
  {
    kind: "openai-compatible",
    name: "Compatible con OpenAI",
    desc: "Ollama, LM Studio, OpenAI, Gemini o cualquier URL /v1.",
  },
]

// Cuántos modelos visibles se listan por proveedor antes del "+N más".
const SHOWN_MODELS = 6

function hostOf(p: ProviderConfig) {
  if (p.kind === "anthropic") return "api.anthropic.com"
  if (p.kind === "openrouter") return "openrouter.ai"
  return p.baseUrl?.replace(/^https?:\/\//, "").split("/")[0] ?? ""
}

// Compatible puede ir sin key (Ollama): ahí no hay nada que avisar.
function keyNote(p: ProviderConfig) {
  if (p.apiKey) return "Key guardada"
  return p.kind === "openai-compatible" ? null : "Sin key"
}

function blank(kind: ProviderKind): ProviderConfig {
  const info = KINDS.find((k) => k.kind === kind)
  if (!info) throw new Error(`Tipo de proveedor desconocido: ${kind}`)
  return {
    id: crypto.randomUUID(),
    kind,
    name: info.name,
    apiKey: "",
    baseUrl: kind === "openai-compatible" ? "" : undefined,
    models: kind === "anthropic" ? [{ id: DEFAULT_ANTHROPIC_MODEL, visible: true }] : [],
  }
}

const isLocal = (url?: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(url ?? "")

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false)
  return (
    <Button
      type="button"
      size="xs"
      variant="ghost"
      onClick={() => {
        void navigator.clipboard?.writeText(text)
        setDone(true)
        setTimeout(() => setDone(false), 1400)
      }}
    >
      {done ? <Check /> : <Copy />}
      {done ? "Copiado" : "Copiar"}
    </Button>
  )
}

// Cómo permitir el origin de la app en cada servidor local conocido.
const CORS_HOWTO: Record<string, { name: string; text: string; cmd?: (origin: string) => string }> =
  {
    ollama: {
      name: "Ollama",
      text: "Cerrá Ollama y arrancalo con tu origin permitido:",
      cmd: (o) => `OLLAMA_ORIGINS=${o} ollama serve`,
    },
    lmstudio: {
      name: "LM Studio",
      text: "Developer → Server Settings → activá “Enable CORS” y reiniciá el servidor.",
    },
  }

// Local = el navegador bloquea la llamada hasta que el servidor acepte el origin de la app. Con
// preset conocido muestra solo SU instrucción; con una URL local propia, todas.
function CorsHint({ preset }: { preset?: string }) {
  const origin = window.location.origin
  const keys = preset && CORS_HOWTO[preset] ? [preset] : Object.keys(CORS_HOWTO)
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-muted p-3 text-sm">
      <div>
        <p className="font-medium">Permití el acceso desde esta app</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          El navegador bloquea las llamadas a tu servidor local hasta que acepte{" "}
          <span className="mono">{origin}</span>.
        </p>
      </div>
      {keys.map((k) => {
        const { name, text, cmd } = CORS_HOWTO[k]
        return (
          <div key={k} className="flex flex-col gap-1.5">
            {keys.length > 1 && (
              <p className="flex items-center gap-1.5 text-xs font-medium">
                <ProviderIcon
                  provider={{ kind: "openai-compatible", preset: k }}
                  className="size-3.5"
                />
                {name}
              </p>
            )}
            <p className="text-xs text-muted-foreground">{text}</p>
            {cmd && (
              <div className="flex items-center gap-2 rounded-md bg-background/60 py-1 pr-1 pl-2.5">
                <code className="mono min-w-0 flex-1 break-all">{cmd(origin)}</code>
                <CopyButton text={cmd(origin)} />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// Altura animada sin medirla (grid 0fr → 1fr). `inert` cerrado: no toma foco ni lo lee un lector.
function Reveal({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <div
      inert={!open}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}

// Input sin caja: la caja es el grupo de filas, no cada campo.
const BARE =
  "h-10 rounded-none border-0 bg-transparent px-0 shadow-none focus-visible:border-0 focus-visible:ring-0"

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex items-center gap-4">
      <span className="w-20 shrink-0 text-sm text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}

type ConnectionResult = "testing" | { ok: boolean; text: string } | null

function ConnectionStatus({ result }: { result: ConnectionResult }) {
  if (!result) return <span className="text-muted-foreground">Sin probar</span>
  if (result === "testing")
    return (
      <span role="status" className="text-muted-foreground">
        Probando…
      </span>
    )
  return (
    <p
      role={result.ok ? "status" : "alert"}
      className={cn("break-words", result.ok ? "text-signal" : "text-destructive")}
    >
      {result.text}
    </p>
  )
}

function ProviderForm({ initial, onDone }: { initial: ProviderConfig; onDone: () => void }) {
  const { settings } = useAgentSettings()
  const [draft, setDraft] = useState(initial)
  // Un solo estado de conexión: null (sin probar) → "testing" → resultado. No hay testing+resultado a la vez.
  const [conn, setConn] = useState<ConnectionResult>(null)
  const testing = conn === "testing"
  const compat = draft.kind === "openai-compatible"
  const patch = (p: Partial<ProviderConfig>) => setDraft((d) => ({ ...d, ...p }))
  const canTest = compat ? !!draft.baseUrl?.trim() : !!draft.apiKey.trim()
  const canSave = canTest && draft.models.some((m) => m.visible)

  async function test() {
    setConn("testing")
    try {
      const probe = { ...draft, apiKey: draft.apiKey.trim() }
      const models = await discoverModels(probe, draft.models)
      setDraft((d) => ({ ...d, models }))
      setConn({ ok: true, text: `Conexión OK: ${models.length} modelos.` })
    } catch (e) {
      // Error crudo; el usuario puede tipear el id del modelo a mano.
      setConn({ ok: false, text: e instanceof Error ? e.message : String(e) })
    }
  }

  return (
    <form
      className="mt-3 flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault()
        if (!canSave) return
        saveAgentSettings(
          withProvider(settings, {
            ...draft,
            name: draft.name.trim() || draft.name,
            apiKey: draft.apiKey.trim(),
            baseUrl: draft.baseUrl?.trim(),
          }),
        )
        onDone()
      }}
    >
      {compat && (
        <div className="flex flex-wrap gap-1">
          {PRESETS.map((p) => (
            <Button
              key={p.key}
              type="button"
              size="xs"
              variant={draft.preset === p.key ? "secondary" : "outline"}
              onClick={() => {
                patch({ preset: p.key, name: p.name, baseUrl: p.baseUrl })
                setConn((c) => (c === "testing" ? c : null))
              }}
            >
              <ProviderIcon
                provider={{ kind: "openai-compatible", preset: p.key }}
                className="size-3.5"
              />
              {p.name}
            </Button>
          ))}
        </div>
      )}

      <div>
        <div className="flex flex-col divide-y divide-border/60 border-y border-border/60">
          <Row label="Nombre">
            <Input
              aria-label="Nombre"
              className={BARE}
              value={draft.name}
              onChange={(e) => patch({ name: e.target.value })}
            />
          </Row>
          {compat && (
            <Row label="Base URL">
              <Input
                aria-label="Base URL"
                className={BARE}
                placeholder="https://…/v1"
                value={draft.baseUrl ?? ""}
                onChange={(e) => patch({ baseUrl: e.target.value, preset: undefined })}
              />
            </Row>
          )}
          <Row label="API key">
            <Input
              type="password"
              aria-label="API key"
              className={BARE}
              placeholder={
                compat ? "opcional" : draft.kind === "anthropic" ? "sk-ant-…" : "sk-or-…"
              }
              autoComplete="off"
              value={draft.apiKey}
              onChange={(e) => patch({ apiKey: e.target.value })}
            />
          </Row>
          <div className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0 text-sm">
              <ConnectionStatus result={conn} />
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={!canTest || testing}
              onClick={test}
            >
              {testing && <Loader2 className="animate-spin" />}
              Probar conexión
            </Button>
          </div>
        </div>
        {compat && (
          <Reveal open={isLocal(draft.baseUrl)}>
            <div className="pt-3">
              <CorsHint preset={draft.preset} />
            </div>
          </Reveal>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <p className="eyebrow">
          Modelos visibles ({draft.models.filter((m) => m.visible).length}/{draft.models.length})
        </p>
        <ProviderModels
          models={draft.models}
          onChange={(models) => setDraft((d) => ({ ...d, models }))}
        />
      </div>

      <div className="flex gap-2">
        <Button type="submit" disabled={!canSave}>
          Guardar
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
      </div>
    </form>
  )
}

// Sección "Proveedor" de Ajustes: varios a la vez, por dispositivo (la key nunca sale del navegador
// salvo hacia el propio Proveedor).
export function ProviderSettings() {
  const { settings, active } = useAgentSettings()
  const [editing, setEditing] = useState<ProviderConfig | null>(null)
  const [removing, setRemoving] = useState<ProviderConfig | null>(null)

  return (
    <section id="agent-provider" className="flex flex-col gap-8">
      {editing ? (
        <ProviderForm key={editing.id} initial={editing} onDone={() => setEditing(null)} />
      ) : (
        <>
          <div className="flex flex-col gap-3">
            {settings.providers.map((p) => {
              const visible = p.models.filter((m) => m.visible)
              const note = keyNote(p)
              return (
                <article key={p.id} className="rounded-xl bg-card shadow-card">
                  <header className="flex items-center gap-3 p-4">
                    <ProviderIcon provider={p} className="size-5" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{p.name}</p>
                      <p className="mono-dim truncate">
                        {hostOf(p)}
                        {note && ` · ${note}`}
                      </p>
                    </div>
                    <Button size="xs" variant="ghost" onClick={() => setEditing(p)}>
                      Editar
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => setRemoving(p)}>
                      Quitar
                    </Button>
                  </header>
                  {visible.length > 0 && (
                    <ul className="flex flex-col border-t px-4 py-2">
                      {visible.slice(0, SHOWN_MODELS).map((m) => (
                        <li key={m.id} className="flex h-8 items-center gap-2">
                          <span className="mono min-w-0 flex-1 truncate">{m.id}</span>
                          {active?.provider.id === p.id && active.modelId === m.id && (
                            <span className="text-xs text-signal">en uso</span>
                          )}
                          {m.caps?.tools && <Wrench className="size-3.5 text-muted-foreground" />}
                          {m.caps?.vision && <Eye className="size-3.5 text-muted-foreground" />}
                        </li>
                      ))}
                      {visible.length > SHOWN_MODELS && (
                        <li className="flex h-8 items-center text-xs text-muted-foreground">
                          +{visible.length - SHOWN_MODELS} más
                        </li>
                      )}
                    </ul>
                  )}
                </article>
              )
            })}
          </div>
          <div className="flex flex-col gap-2">
            <p className="eyebrow">Agregar proveedor</p>
            <ul className="flex flex-col divide-y border-y">
              {KINDS.map((k) => (
                <li key={k.kind}>
                  <button
                    type="button"
                    onClick={() => setEditing(blank(k.kind))}
                    className="flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left outline-none hover:bg-foreground/4 focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <ProviderIcon provider={{ kind: k.kind }} className="size-5" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{k.name}</span>
                      <span className="block text-xs text-muted-foreground">{k.desc}</span>
                    </span>
                    <Plus className="text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
      <ConfirmDelete
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        what={removing?.name ?? ""}
        verb="Quitar"
        onConfirm={() => {
          if (!removing) return
          saveAgentSettings(withoutProvider(settings, removing.id))
          if (editing?.id === removing.id) setEditing(null)
        }}
      />
    </section>
  )
}
