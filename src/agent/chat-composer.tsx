import { useEffect, useImperativeHandle, useReducer, useRef, useState, type Ref } from "react"
import { ArrowUp, Paperclip, Plus, Search, Square, X } from "lucide-react"
import { toast } from "sonner"
import type { ModelMessage } from "ai"
import { Button } from "@/core/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/ui/popover"
import { Textarea } from "@/core/ui/textarea"
import { mapConcurrent } from "@/core/lib/map-concurrent"
import { store } from "@/core/store"
import type { OpenContext } from "@/core/agent/prompt"
import type { AgentSettings, Caps, ProviderConfig } from "@/core/agent/provider"
import type { Meter } from "@/core/agent/chats"
import type { Skill } from "@/core/agent/skills"
import {
  addPicked,
  contextRefKey,
  findMention,
  inspectUserMessage,
  readFile,
  resolveRef,
  supportsVision,
  takenKeys,
  type Attachment,
  type ContextRef,
  type Picked,
} from "@/core/agent/attachments"
import { useAgentUi } from "@/agent/agent-ui-context"
import { ContextList, useContextList, type ContextOption } from "@/agent/context-list"
import { ApprovalPicker } from "@/agent/approval-picker"
import { ContextRing } from "@/agent/context-ring"
import { ModelPicker } from "@/agent/model-picker"

type PickedItem = Picked & { id: string }
const identify = (p: Picked): PickedItem => ({ ...p, id: crypto.randomUUID() })

type SlashOption = { name: string; description: string }

// Comandos built-in: se ejecutan al elegirlos, no escriben nada en el composer.
const SLASH_COMMANDS: SlashOption[] = [{ name: "new", description: "Empezar un chat nuevo" }]

// `/` solo al inicio del mensaje, hasta el caret y sin espacios: `/res`.
function findSlash(text: string, caret: number) {
  const m = /^\/([a-z0-9-]*)$/.exec(text.slice(0, caret))
  return m ? m[1] : null
}

type ComposerState = {
  draft: string
  caret: number
  picked: PickedItem[]
  chipOff: boolean
  ctxId?: string
}

type ComposerAction =
  | { type: "type"; draft: string; caret: number }
  | { type: "caret"; caret: number }
  | { type: "fill"; text: string }
  | { type: "cut"; from: number; to: number }
  | { type: "pick"; items: PickedItem[] }
  | { type: "unpick"; id: string }
  | { type: "chipOff" }
  | { type: "context"; id?: string }
  | { type: "clearDraft" }
  | { type: "sent" }

const composerReducers: {
  [K in ComposerAction["type"]]: (
    s: ComposerState,
    a: Extract<ComposerAction, { type: K }>,
  ) => ComposerState
} = {
  type: (s, a) => ({ ...s, draft: a.draft, caret: a.caret }),
  caret: (s, a) => ({ ...s, caret: a.caret }),
  fill: (s, a) => ({ ...s, draft: a.text, caret: a.text.length }),
  cut: (s, a) => ({
    ...s,
    draft: s.draft.slice(0, a.from) + s.draft.slice(a.to),
    caret: a.from,
  }),
  pick: (s, a) => ({
    ...s,
    picked: a.items.reduce((items, item) => addPicked(items, item), s.picked),
  }),
  unpick: (s, a) => ({ ...s, picked: s.picked.filter((p) => p.id !== a.id) }),
  chipOff: (s) => ({ ...s, chipOff: true }),
  context: (s, a) => ({ ...s, ctxId: a.id, chipOff: false }),
  clearDraft: (s) => ({ ...s, draft: "", caret: 0 }),
  sent: (s) => ({ ...s, draft: "", caret: 0, picked: [] }),
}

function composerReducer(s: ComposerState, a: ComposerAction): ComposerState {
  const handler = composerReducers[a.type] as (s: ComposerState, a: ComposerAction) => ComposerState
  return handler(s, a)
}

function SlashPopover({
  options,
  active,
  onHover,
  onChoose,
}: {
  options: SlashOption[]
  active: number
  onHover: (i: number) => void
  onChoose: (s: SlashOption) => void
}) {
  return (
    <div
      role="listbox"
      aria-label="Comandos y skills"
      className="absolute right-3 bottom-full left-3 z-10 mb-1 flex h-64 flex-col overflow-hidden rounded-menu border bg-popover shadow-lg"
    >
      <p className="shrink-0 px-3 pt-2 pb-1 text-xs text-muted-foreground">Comandos y skills</p>
      <div className="min-h-0 flex-1 overflow-y-auto p-1">
        {options.length === 0 && (
          <p className="px-3 py-2 text-sm text-muted-foreground">Nada coincide</p>
        )}
        {options.map((s, i) => (
          <div
            key={s.name}
            role="option"
            tabIndex={-1}
            aria-selected={i === active}
            ref={(el) => {
              if (el && i === active) el.scrollIntoView({ block: "nearest" })
            }}
            onMouseEnter={() => onHover(i)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onChoose(s)}
            className="flex cursor-pointer items-baseline gap-3 rounded-menu-item px-3 py-1.5 aria-selected:bg-muted"
          >
            <span className="font-mono text-sm">/{s.name}</span>
            <span className="truncate text-xs text-muted-foreground">{s.description}</span>
          </div>
        ))}
      </div>
      <p className="shrink-0 border-t px-3 py-1.5 text-xs text-muted-foreground max-md:hidden">
        ↑ ↓ elegir · ⏎ usar · esc cerrar
      </p>
    </div>
  )
}

function MentionPopover({
  list,
  onChoose,
}: {
  list: ContextList
  onChoose: (o: ContextOption) => void
}) {
  return (
    <div className="absolute right-3 bottom-full left-3 z-10 mb-1 flex h-72 flex-col overflow-hidden rounded-xl border bg-popover shadow-lg">
      <ContextList list={list} onPick={onChoose} />
      <p className="shrink-0 border-t px-3 py-1.5 text-xs text-muted-foreground max-md:hidden">
        ← → categoría · ⏎ elegir · esc cerrar
      </p>
    </div>
  )
}

// El `+` del composer: comparte la resolución de referencias con `@` más archivos locales.
function AttachPopover({
  caps,
  open,
  taken,
  onPick,
  onPickRef,
}: {
  caps?: Caps
  open: OpenContext
  taken: string[]
  onPick: (p: Picked) => void
  onPickRef: (r: ContextRef, label: string) => void
}) {
  const searchInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [on, setOn] = useState(false)
  const [q, setQ] = useState("")
  const vision = supportsVision(caps)
  const list = useContextList(open, q, taken, { arrows: false })

  function close() {
    setOn(false)
    setQ("")
  }

  function choose(o: ContextOption) {
    onPickRef({ kind: o.kind, id: o.id }, o.label || "(sin título)")
    close()
  }

  async function pickFiles(files: FileList | null) {
    const batch = Array.from(files ?? [])
    if (fileInput.current) fileInput.current.value = ""
    const results = await mapConcurrent(batch, 4, async (f) => {
      try {
        return { picked: { label: f.name, attachment: await readFile(f) } }
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) }
      }
    })
    for (const result of results) {
      if (result.picked) onPick(result.picked)
      else toast.error(result.error)
    }
  }

  return (
    <>
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        accept={`text/*,.md,.csv,.json,.yml,.yaml,.ts,.tsx,.js,.jsx,.py,.sql${vision ? ",image/*" : ""}`}
        onChange={(e) => void pickFiles(e.target.files)}
      />
      <Popover open={on} onOpenChange={(o) => (o ? setOn(true) : close())}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Adjuntar">
            <Plus />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="start"
          variant="search"
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            searchInput.current?.focus()
          }}
          className="h-80 w-96 max-w-[calc(100vw-1.5rem)]"
        >
          <div className="flex shrink-0 items-center gap-2 border-b px-3">
            <Search className="size-4 text-muted-foreground" />
            <input
              ref={searchInput}
              aria-label="Buscar contexto"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => list.onKeyDown(e, choose, close)}
              placeholder="Buscar nota, notebook o hábito"
              className="h-10 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <ContextList list={list} onPick={choose} />
          <button
            type="button"
            onClick={() => {
              close()
              fileInput.current?.click()
            }}
            className="flex shrink-0 items-center gap-3 border-t px-4 py-2.5 text-left text-sm hover:bg-muted"
          >
            <Paperclip className="size-4 text-muted-foreground" />
            Archivo{vision ? " o imagen" : ""}…
            {!vision && (
              <span className="ml-auto text-xs text-muted-foreground">sin visión: solo texto</span>
            )}
          </button>
        </PopoverContent>
      </Popover>
    </>
  )
}

export type ChatComposerHandle = {
  fill: (text: string) => void
  clearDraft: () => void
}

export type ChatComposerProps = {
  open: OpenContext
  skills: Skill[]
  caps?: Caps
  messages: ModelMessage[]
  busy: boolean
  settings: AgentSettings
  active: { provider: ProviderConfig; modelId: string }
  meter: Meter | null
  onSend: (text: string, context: OpenContext, attachments: Attachment[]) => void
  onStop: () => void
  onNewChat: () => void
  className?: string
  ref?: Ref<ChatComposerHandle>
}

// Composer unificado del Agente: borrador, caret, chips de contexto/adjuntos, `@`, `/`,
// historial `↑↓` y precedencia de teclado en un único módulo profundo.
export function ChatComposer({
  open,
  skills,
  caps,
  messages,
  busy,
  settings,
  active,
  meter,
  onSend,
  onStop,
  onNewChat,
  className,
  ref,
}: ChatComposerProps) {
  const openId = open?.id
  const input = useRef<HTMLTextAreaElement>(null)
  const [state, dispatch] = useReducer(composerReducer, openId, (ctxId): ComposerState => ({
    draft: "",
    caret: 0,
    picked: [],
    chipOff: false,
    ctxId,
  }))
  // El chip quitado vuelve al cambiar lo abierto (contexto por turno, no preferencia).
  if (state.ctxId !== openId) dispatch({ type: "context", id: openId })

  const { draft, caret, picked, chipOff } = state
  const turnOpen = chipOff ? null : open
  // Lo que ya es chip (adjunto o contexto abierto) no se ofrece de nuevo en `@` ni en `+`.
  const taken = [...takenKeys(picked), ...(turnOpen ? [contextRefKey(turnOpen)] : [])]

  // "Preguntar a la IA" desde el editor: el adjunto pendiente se consume una vez y enfoca el input.
  // Lo mismo con un texto a medio escribir (`compose`).
  const { pending, pendingText, clearPending } = useAgentUi()
  useEffect(() => {
    if (!pending.length && !pendingText) return
    if (pending.length) dispatch({ type: "pick", items: pending.map(identify) })
    if (pendingText) dispatch({ type: "fill", text: pendingText })
    clearPending()
    input.current?.focus()
  }, [pending, pendingText, clearPending])

  // Flujo único de adjuntos y referencias compartidos entre `@` y `+`.
  const pick = (p: Picked) => dispatch({ type: "pick", items: [identify(p)] })
  async function pickRef(r: ContextRef, label: string) {
    const contextRef: ContextRef = { kind: r.kind, id: r.id }
    try {
      pick({ label, attachment: await resolveRef(store, contextRef), ref: contextRef })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    }
  }

  // Historial ↑/↓: lee mensajes del usuario mediante `inspectUserMessage`.
  const sentMessages = messages.flatMap((m) =>
    m.role === "user" ? [inspectUserMessage(m).text] : [],
  )
  const hist = useRef<number | null>(null)
  const stash = useRef("")

  function fill(text: string) {
    dispatch({ type: "fill", text })
    input.current?.focus()
  }

  function clearDraft() {
    hist.current = null
    setDismissedMention(null)
    setDismissedSlash(null)
    dispatch({ type: "clearDraft" })
  }

  useImperativeHandle(ref, () => ({ fill, clearDraft }))

  // Menú `@`
  const [dismissedMention, setDismissedMention] = useState<number | null>(null)
  const mention = findMention(draft, caret)
  const mentionOpen = mention !== null && dismissedMention !== mention.start
  const mentionList = useContextList(open, mention?.query ?? "", taken)

  function chooseMention(o: ContextOption) {
    if (!mention) return
    dispatch({ type: "cut", from: mention.start, to: mention.start + 1 + mention.query.length })
    void pickRef({ kind: o.kind, id: o.id }, o.label || "(sin título)")
  }

  // Menú `/`
  const [slashIdx, setSlashIdx] = useState(0)
  const [dismissedSlash, setDismissedSlash] = useState<string | null>(null)
  const slashQuery = findSlash(draft, caret)
  const slashOpen = slashQuery !== null && dismissedSlash !== draft
  const slashOptions =
    slashQuery === null
      ? []
      : [...SLASH_COMMANDS, ...skills].filter((s) => s.name.includes(slashQuery))
  const slashActive = Math.min(slashIdx, Math.max(slashOptions.length - 1, 0))

  function chooseSlash(s: SlashOption) {
    if (SLASH_COMMANDS.some((c) => c.name === s.name)) {
      clearDraft()
      onNewChat()
    } else {
      fill(`/${s.name} `)
    }
  }

  function recallHistory(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const { value, selectionStart: a, selectionEnd: b } = e.currentTarget
    const up = e.key === "ArrowUp"
    if (e.shiftKey || a !== b || (hist.current === null && !up)) return false
    // Solo en la primera (↑) / última (↓) línea: en el medio de un texto multilínea mueve el cursor.
    if (up ? value.slice(0, a).includes("\n") : value.slice(a).includes("\n")) return false
    const i = up ? (hist.current ?? sentMessages.length) - 1 : hist.current! + 1
    if (i < 0) return false
    if (hist.current === null) stash.current = value
    hist.current = i < sentMessages.length ? i : null
    fill(i < sentMessages.length ? sentMessages[i] : stash.current)
    e.preventDefault()
    return true
  }

  function submit() {
    const text = draft.trim()
    if (!text || busy) return
    hist.current = null
    setDismissedMention(null)
    setDismissedSlash(null)
    dispatch({ type: "sent" })
    onSend(
      text,
      turnOpen,
      picked.map((p) => p.attachment),
    )
  }

  // Precedencia de teclado en un solo lugar: `@` → `/` → historial `↑↓` → `Enter` para enviar.
  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (
      mentionOpen &&
      mentionList.onKeyDown(e, chooseMention, () => setDismissedMention(mention.start))
    ) {
      return
    }

    if (slashOpen) {
      const n = slashOptions.length
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (n > 0) {
          setSlashIdx((slashActive + (e.key === "ArrowDown" ? 1 : n - 1)) % n)
          e.preventDefault()
          return
        }
      } else if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
        if (slashOptions[slashActive]) {
          chooseSlash(slashOptions[slashActive])
          e.preventDefault()
          return
        }
      } else if (e.key === "Escape") {
        setDismissedSlash(draft)
        e.preventDefault()
        return
      }
    }

    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && recallHistory(e)) return

    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <div className="relative shrink-0 p-3">
      <div className={className}>
        {mentionOpen && <MentionPopover list={mentionList} onChoose={chooseMention} />}
        {slashOpen && (
          <SlashPopover
            options={slashOptions}
            active={slashActive}
            onHover={setSlashIdx}
            onChoose={chooseSlash}
          />
        )}
        {/* Una sola tarjeta: chips, texto y barra de acciones (modelo, aprobación, enviar). */}
        <div className="flex flex-col gap-1 rounded-xl bg-card p-3 ring-1 ring-border transition-shadow duration-150 focus-within:ring-2 focus-within:ring-ring/50">
          {/* Chips solo si hay (contexto abierto o adjuntos): sin chips no hay fila vacía arriba. */}
          {(turnOpen || picked.length > 0) && (
            <div className="flex min-w-0 flex-wrap gap-1">
              {turnOpen && (
                <span className="flex w-fit max-w-full items-center gap-1 rounded-pill bg-muted py-0.5 pr-1 pl-3 text-xs">
                  <span className="truncate">{turnOpen.title || "(sin título)"}</span>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Quitar contexto"
                    onClick={() => dispatch({ type: "chipOff" })}
                  >
                    <X />
                  </Button>
                </span>
              )}
              {picked.map((p) => (
                <span
                  key={p.id}
                  className="flex w-fit max-w-full items-center gap-1 rounded-pill bg-muted py-0.5 pr-1 pl-3 text-xs"
                >
                  <span className="truncate">{p.label}</span>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Quitar adjunto"
                    onClick={() => dispatch({ type: "unpick", id: p.id })}
                  >
                    <X />
                  </Button>
                </span>
              ))}
            </div>
          )}
          <Textarea
            aria-label="Mensaje al Agente"
            ref={input}
            rows={1}
            value={draft}
            placeholder="Preguntale al Agente, @ contexto, / skills"
            onChange={(e) => {
              hist.current = null
              dispatch({ type: "type", draft: e.target.value, caret: e.target.selectionStart })
            }}
            onSelect={(e) => dispatch({ type: "caret", caret: e.currentTarget.selectionStart })}
            onKeyDown={handleKeyDown}
            className="max-h-40 min-h-10 resize-none rounded-none border-0 bg-transparent px-2 py-2 shadow-none focus-visible:ring-0 dark:bg-transparent"
          />
          <div className="flex items-center gap-0.5 [&_button]:max-md:h-11">
            <div className="shrink-0 [&_button]:max-md:size-11">
              <AttachPopover
                caps={caps}
                open={open}
                taken={taken}
                onPick={pick}
                onPickRef={(r, label) => void pickRef(r, label)}
              />
            </div>
            {/* min-w-0 + truncate: en el sidebar angosto los pickers se recortan, nunca empujan Enviar. */}
            <div className="flex min-w-0 flex-1 items-center [&_button]:min-w-0 [&_button]:shrink [&>*]:min-w-0">
              <ModelPicker settings={settings} active={active} />
              <ApprovalPicker />
            </div>
            <ContextRing provider={active.provider} modelId={active.modelId} meter={meter} />
            {busy ? (
              <Button
                size="icon-sm"
                aria-label="Detener"
                onClick={onStop}
                className="shrink-0 rounded-pill max-md:size-11"
              >
                <Square />
              </Button>
            ) : (
              <Button
                size="icon-sm"
                aria-label="Enviar"
                disabled={!draft.trim()}
                onClick={submit}
                className="shrink-0 rounded-pill max-md:size-11"
              >
                <ArrowUp />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
