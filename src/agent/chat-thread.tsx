import { useEffect, useRef, useState } from "react"
import { Check } from "lucide-react"
import type { ModelMessage } from "ai"
import { keyedItems } from "@/core/lib/keyed-items"
import { cn, lastSentence } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import type { OpenContext } from "@/core/agent/prompt"
import { inspectUserMessage } from "@/core/agent/attachments"
import { thinkingMs } from "@/core/agent/agent-chat"
import { ChatMarkdown } from "@/agent/chat-markdown"
import { ProposalCard } from "@/agent/proposal-card"
import type { useAgentChat } from "@/agent/use-agent-chat"

type ChatState = ReturnType<typeof useAgentChat>

export type ChatThreadState = Pick<
  ChatState,
  | "chatId"
  | "messages"
  | "busy"
  | "proposal"
  | "approve"
  | "discard"
  | "undoable"
  | "blocked"
  | "undo"
  | "live"
  | "tool"
  | "error"
  | "retryable"
  | "retry"
  | "malformed"
  | "resume"
> & { last: Pick<NonNullable<ChatState["last"]>, "finish"> | null }

// Error crudo del Proveedor → frase que dice qué hacer. El crudo sigue a un click ("Detalle"):
// el usuario necesita verlo tal cual (401, CORS, red). Heurística por regex: lo que no reconoce
// cae en el genérico.
function describeError(raw: string): string {
  if (/401|authentication|invalid.*key|api[-_ ]?key/i.test(raw))
    return "La key del Proveedor no es válida. Revisala en Ajustes."
  if (/429|rate.?limit|quota|overloaded/i.test(raw))
    return "El Proveedor está limitando las llamadas. Esperá un momento y reintentá."
  if (/failed to fetch|econnrefused|network|cors/i.test(raw))
    return "No se pudo conectar con el Proveedor. ¿Está corriendo el servidor?"
  return "El Proveedor devolvió un error."
}

// Resultado de cada tool-call (viene en un mensaje `tool` aparte, por toolCallId).
function toolResults(messages: ModelMessage[]) {
  const out = new Map<string, { text: string; isError: boolean }>()
  for (const m of messages)
    if (m.role === "tool")
      for (const p of m.content)
        if (p.type === "tool-result") {
          const o = p.output as { type?: string; value?: unknown }
          out.set(p.toolCallId, {
            text: typeof o.value === "string" ? o.value : JSON.stringify(o.value ?? o, null, 2),
            isError: o.type === "error-text" || o.type === "error-json",
          })
        }
  return out
}

// Mensaje del usuario como título del turno: cerrado = máx. 2 líneas; el click lo despliega.
function UserMessage({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => setOpen((o) => !o)}
      className={cn(
        "w-full cursor-pointer text-left text-lg leading-snug whitespace-pre-wrap",
        !open && "line-clamp-2",
      )}
    >
      {children}
    </button>
  )
}

const errorLink =
  "w-fit cursor-pointer text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground"

// Error o corte del turno, solo texto: qué pasó, una acción opcional y el detalle crudo.
// `info` = no es un error (límite de pasos, detenido): color neutro.
function ErrorLine({
  title,
  detail,
  action,
  onAction,
  info,
}: {
  title: string
  detail?: string
  action?: string
  onAction?: () => void
  info?: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <div role={info ? "status" : "alert"} className="fade-in flex flex-col gap-1.5">
      <p className={cn("text-sm break-words", info ? "text-muted-foreground" : "text-destructive")}>
        {title}
      </p>
      {(action || detail) && (
        <div className="flex gap-3">
          {action && (
            <button type="button" onClick={onAction} className={cn(errorLink, "text-foreground")}>
              {action}
            </button>
          )}
          {detail && (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
              className={errorLink}
            >
              Detalle
            </button>
          )}
        </div>
      )}
      {open && detail && (
        <pre className="fade-in max-h-40 overflow-auto rounded-md bg-muted p-2 font-mono text-xs break-words whitespace-pre-wrap text-destructive">
          {detail}
        </pre>
      )}
    </div>
  )
}

// Mismo ritmo que la Habilidad en el editor: una frase cada 1.2 s como mucho, si no parpadea.
const REASONING_STEP_MS = 1200

// Razonamiento del modelo, solo texto: siempre cerrado y abre al click. Terminado dice
// "Pensó durante N s"; en vivo muestra su última frase completa en una línea. El texto es
// salida del modelo: se pinta inerte (texto plano).
function ReasoningBlock({
  ms,
  live,
  children,
}: {
  ms?: number
  // Llegando por stream; al cerrar el paso lo reemplaza el bloque final.
  live?: boolean
  children?: string
}) {
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState("")
  const at = useRef(0)
  const next = live ? lastSentence(children ?? "") : ""
  useEffect(() => {
    if (!next || next === shown) return
    const t = setTimeout(
      () => {
        setShown(next)
        at.current = Date.now()
      },
      Math.max(0, REASONING_STEP_MS - (Date.now() - at.current)),
    )
    return () => clearTimeout(t)
  }, [next, shown])
  const secs = Math.max(1, Math.round((ms ?? 0) / 1000))
  const label = live ? shown || "Pensando…" : ms === undefined ? "Pensó" : `Pensó durante ${secs} s`
  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        aria-expanded={open}
        disabled={!children}
        onClick={() => setOpen((o) => !o)}
        className="flex max-w-full cursor-pointer items-center gap-1.5 text-left text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground disabled:pointer-events-none"
      >
        {!live && ms !== undefined && <Check className="size-3.5 shrink-0" aria-hidden />}
        {/* text-muted-foreground: el `color: transparent` de .shimmer deja la base invisible. */}
        <span className={cn("truncate", live && "shimmer text-muted-foreground")}>{label}</span>
      </button>
      {open && children && (
        <p className="fade-in border-l pl-3 text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">
          {children}
        </p>
      )}
    </div>
  )
}

const TOOL_STATES = {
  error: { label: "falló", className: "text-destructive" },
  done: { label: "completado", className: "text-signal" },
  running: { label: "ejecutando…", className: "shimmer" },
}

// Una llamada a tool, como una línea de texto: nombre + estado. Al abrir, los parámetros en una
// línea y el resultado. Sin resultado y con el Agente ocupado = ejecutando; sin resultado y
// ocioso (turno abortado) = sin estado.
function ToolBlock({
  name,
  input,
  result,
  isError,
  busy,
}: {
  name: string
  input: unknown
  result?: string
  isError?: boolean
  busy: boolean
}) {
  const [open, setOpen] = useState(false)
  const state =
    result === undefined
      ? busy
        ? TOOL_STATES.running
        : null
      : TOOL_STATES[isError ? "error" : "done"]
  const params = Object.entries((input ?? {}) as object)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join(" · ")
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-fit cursor-pointer items-baseline gap-2 text-left text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground"
      >
        <span className="font-mono text-xs">{name}</span>
        {state && <span className={cn("text-xs", state.className)}>{state.label}</span>}
      </button>
      {open && (
        <div className="fade-in flex flex-col gap-1 border-l pl-3 font-mono text-xs">
          {params && <span className="break-words text-muted-foreground">{params}</span>}
          {result !== undefined && (
            <pre
              className={cn(
                "max-h-40 overflow-auto break-words whitespace-pre-wrap",
                isError && "text-destructive",
              )}
            >
              {result}
            </pre>
          )}
        </div>
      )}
    </div>
  )
}

function messagePartKey(part: { type: string; text?: string; toolCallId?: string }) {
  return JSON.stringify([part.type, part.toolCallId ?? part.text])
}

function messageKey(message: ModelMessage) {
  const { role, content } = message
  // No usar el contenido de archivos adjuntos ni los resultados como claves.
  const text = typeof content === "string" ? content : content.map(messagePartKey)
  return JSON.stringify([role, text])
}

function Thread({
  messages,
  busy,
  from = 0,
  to = messages.length,
}: {
  messages: ModelMessage[]
  busy: boolean
  from?: number
  to?: number
}) {
  const results = toolResults(messages)
  return keyedItems(messages.slice(from, to), messageKey).map(({ key, item: m }) => {
    if (m.role === "user") {
      const info = inspectUserMessage(m)
      return (
        <div key={key} className="flex flex-col gap-2">
          <UserMessage>{info.text}</UserMessage>
          {info.attachmentCount > 0 && (
            <span className="mono-dim">adjuntos: {info.attachmentCount}</span>
          )}
          {info.skillName && (
            <ToolBlock
              name={`skill_${info.skillName}`}
              input={{ argumentos: info.text.replace(/^\/\S+\s*/, "") }}
              result={info.skillInstruction ?? undefined}
              busy={false}
            />
          )}
        </div>
      )
    }
    if (m.role !== "assistant" || typeof m.content === "string")
      return m.role === "assistant" ? (
        <ChatMarkdown key={key}>{m.content as string}</ChatMarkdown>
      ) : null
    return (
      <div key={key} className="flex flex-col gap-2">
        {keyedItems(m.content, messagePartKey).map(({ key: partKey, item: part }) =>
          part.type === "text" ? (
            <ChatMarkdown key={partKey}>{part.text}</ChatMarkdown>
          ) : part.type === "reasoning" ? (
            part.text ? (
              <ReasoningBlock key={partKey} ms={thinkingMs(part)}>
                {part.text}
              </ReasoningBlock>
            ) : null
          ) : part.type === "tool-call" ? (
            <ToolBlock
              key={partKey}
              name={part.toolName}
              input={part.input}
              result={results.get(part.toolCallId)?.text}
              isError={results.get(part.toolCallId)?.isError}
              busy={busy}
            />
          ) : null,
        )}
      </div>
    )
  })
}

function UndoTurn({
  labels,
  blocked,
  undo,
}: {
  labels: ChatState["undoable"]
  blocked: ChatState["blocked"]
  undo: ChatState["undo"]
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border p-3 text-sm">
      <span className="mono-dim">Último cambio aplicado: {labels.join(" · ")}</span>
      {blocked && (
        <p role="alert" className="text-destructive">
          Esto cambió desde que se aplicó: {blocked.join(", ")}
        </p>
      )}
      <div className="flex gap-2">
        {blocked ? (
          <Button size="sm" variant="destructive" onClick={() => void undo({ force: true })}>
            Deshacer igual
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => void undo()}>
            Deshacer
          </Button>
        )}
      </div>
    </div>
  )
}

function LiveResponse({ busy, live, tool }: Pick<ChatState, "busy" | "live" | "tool">) {
  return (
    <>
      {live.reasoning && <ReasoningBlock live>{live.reasoning}</ReasoningBlock>}
      {live.text && <ChatMarkdown>{live.text}</ChatMarkdown>}
      {busy && !live.reasoning && !live.text && (
        <span role="status" className="shimmer w-fit text-sm text-muted-foreground">
          {tool === "read" ? "Leyendo…" : tool ? "Preparando cambios…" : "Pensando…"}
        </span>
      )}
    </>
  )
}

function TurnFeedback({
  chat,
  context: turnOpen,
}: {
  chat: ChatThreadState
  context: OpenContext
}) {
  const {
    proposal,
    approve,
    discard,
    undoable,
    busy,
    blocked,
    undo,
    live,
    tool,
    error,
    retryable,
    retry,
    malformed,
    last,
    resume,
  } = chat
  return (
    <>
      {proposal && (
        <ProposalCard
          proposal={proposal.value}
          status={proposal.status}
          onApprove={() => void approve()}
          onDiscard={discard}
        />
      )}
      {!busy && undoable.length > 0 && <UndoTurn labels={undoable} blocked={blocked} undo={undo} />}
      <LiveResponse busy={busy} live={live} tool={tool} />
      {error && (
        <ErrorLine
          title={describeError(error)}
          detail={error}
          action={retryable && !busy ? "Reintentar" : undefined}
          onAction={() => void retry(turnOpen)}
        />
      )}
      {malformed !== null && (
        <ErrorLine
          title="El modelo no logró llamar bien a las tools."
          detail={malformed}
          action="Reintentar"
          onAction={() => void retry(turnOpen)}
        />
      )}
      {/* Los tokens viven en el anillo del composer; acá solo cómo terminó el turno. */}
      {last && !busy && (last.finish === "limit" || last.finish === "aborted") && (
        <ErrorLine
          info
          title={last.finish === "limit" ? "Llegué al límite de pasos." : "Detenido."}
          action="Continuar"
          onAction={() => void resume(turnOpen)}
        />
      )}
    </>
  )
}

export function ChatThread({ chat, context }: { chat: ChatThreadState; context: OpenContext }) {
  const { chatId, messages, busy } = chat
  const turn = useRef<HTMLDivElement>(null)
  // Último turno = último mensaje del usuario + lo que vino después (estilo ChatGPT).
  const lastUser = messages.findLastIndex((m) => m.role === "user")
  // Al enviar (o abrir un chat) el turno sube arriba; la respuesta crece hacia abajo sin arrastrar
  // el scroll, como ChatGPT.
  useEffect(() => {
    turn.current?.scrollIntoView({ block: "start" })
  }, [lastUser, chatId])

  return (
    <>
      <Thread key={`${chatId}-past`} messages={messages} busy={busy} to={Math.max(lastUser, 0)} />
      {/* min-h-full: el turno ocupa al menos el alto visible, así el mensaje enviado puede
          subir arriba con espacio libre debajo para la respuesta. */}
      <div
        ref={turn}
        className={cn(
          "flex shrink-0 scroll-mt-3 flex-col gap-3",
          messages.length > 0 && "min-h-full pb-16",
        )}
      >
        <Thread
          key={`${chatId}-current`}
          messages={messages}
          busy={busy}
          from={Math.max(lastUser, 0)}
        />
        <TurnFeedback chat={chat} context={context} />
      </div>
    </>
  )
}
