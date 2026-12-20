import { toolResults } from "@/agent/tool-results"
import { useEffect, useRef, useState } from "react"
import { useMatch } from "react-router-dom"
import {
  Bot,
  Check,
  ChevronDown,
  Maximize2,
  Minimize2,
  Plus,
  Trash2,
  ChevronsRight,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { useIsMobile } from "@/core/lib/hooks/use-mobile"
import { keyedItems } from "@/core/lib/keyed-items"
import { cn } from "@/core/lib/utils"
import type { ModelMessage } from "ai"
import { Button } from "@/core/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/core/ui/dropdown-menu"
import { Kbd } from "@/core/ui/kbd"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/core/ui/empty"
import { useSnapshot } from "@/core/lib/snapshot"
import { chatTitle, relativeDay, type Chat } from "@/core/agent/chats"
import type { OpenContext } from "@/core/agent/prompt"
import { useAgentSettings, type AgentSettings, type ProviderConfig } from "@/core/agent/provider"
import { inspectUserMessage } from "@/core/agent/attachments"
import { useAgentUi, type SurfaceMode } from "@/agent/agent-ui"
import { ChatComposer, type ChatComposerHandle } from "@/agent/chat-composer"
import { useSkills } from "@/agent/use-skills"
import { ChatMarkdown } from "@/agent/chat-markdown"
import { ErrorLine } from "@/agent/error-line"
import { describeError } from "@/agent/describe-error"
import { UserMessage } from "@/agent/user-message"
import { ToolBlock } from "@/agent/tool-block"
import { ReasoningBlock } from "@/agent/reasoning-block"
import { thinkingMs } from "@/core/agent/agent-chat"
import { ProposalCard } from "@/agent/proposal-card"
import { useAgentChat } from "@/agent/use-agent-chat"

// Qué tiene abierto el usuario, según la ruta: la nota (con notebook o suelta) o el notebook.
function useOpenContext(): OpenContext {
  const { dialogNote } = useAgentUi()
  const inNote = useMatch("/notebook/:id/:noteId")
  const inNotebook = useMatch("/notebook/:id")
  const standalone = useMatch("/note/:id")
  const noteId = inNote?.params.noteId ?? standalone?.params.id
  const notebookId = inNote?.params.id ?? inNotebook?.params.id
  const { data } = useSnapshot((s): OpenContext => {
    const note = noteId ? s.notes.find((n) => n.id === noteId) : undefined
    if (note) return { kind: "nota", id: note.id, title: note.title }
    const nb = notebookId ? s.notebooks.find((n) => n.id === notebookId) : undefined
    return nb ? { kind: "notebook", id: nb.id, title: nb.name } : null
  })
  return dialogNote ? { kind: "nota", ...dialogNote } : (data ?? null)
}

const RECENT = 5

// Título del header = trigger del historial. Bloqueado solo con el Agente ocupado.
function ChatsMenu({
  title,
  chats,
  activeId,
  disabled,
  onOpen,
  onRemove,
}: {
  title: string
  chats: Chat[]
  activeId: string
  disabled: boolean
  onOpen: (id: string) => void
  onRemove: (id: string) => void
}) {
  const [all, setAll] = useState(false)
  const shown = all ? chats : chats.slice(0, RECENT)
  return (
    <DropdownMenu onOpenChange={(o) => o || setAll(false)}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label="Chats"
          disabled={disabled}
          className="min-w-0 shrink px-4 text-sm font-medium"
        >
          <span className="truncate">{title}</span>
          <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-72">
        <DropdownMenuLabel>Chats</DropdownMenuLabel>
        {shown.length === 0 && <p className="mono-dim px-2 py-1.5">Todavía no hay chats</p>}
        {shown.map((c) => (
          <DropdownMenuItem key={c.id} className="gap-2" onSelect={() => onOpen(c.id)}>
            <span className="truncate">{chatTitle(c.messages)}</span>
            {c.id === activeId ? (
              <Check className="ml-auto size-4 shrink-0" />
            ) : (
              <span className="mono-dim ml-auto shrink-0">
                {relativeDay(c.updatedAt, Date.now())}
              </span>
            )}
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Borrar chat"
              className="shrink-0"
              onClick={(e) => {
                e.stopPropagation()
                onRemove(c.id)
              }}
            >
              <Trash2 />
            </Button>
          </DropdownMenuItem>
        ))}
        {!all && chats.length > RECENT && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault()
                setAll(true)
              }}
            >
              Ver todos
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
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

type ChatState = ReturnType<typeof useAgentChat>

function ChatHeader({
  chat,
  onSelect,
  onNew,
}: {
  chat: Pick<ChatState, "messages" | "chats" | "chatId" | "canSwitch" | "busy" | "remove">
  onSelect: (id: string) => void
  onNew: () => void
}) {
  const { messages, chats, chatId, canSwitch, busy, remove } = chat
  const { close, expand, docked } = useChatHeaderControls(chatId)
  // PanelControls ocupa la esquina del notebook en desktop: el header le deja sitio.
  return (
    <header className={cn("flex h-12 shrink-0 items-center gap-1 px-3", docked && "pr-17")}>
      <ChatsMenu
        title={chatTitle(messages)}
        chats={chats}
        activeId={chatId}
        disabled={!canSwitch}
        onOpen={onSelect}
        onRemove={remove}
      />
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Nuevo chat"
            className="ml-auto shrink-0"
            disabled={busy || messages.length === 0}
            onClick={onNew}
          >
            <Plus />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Nuevo chat</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={expand.label}
            className="shrink-0"
            onClick={expand.run}
          >
            <expand.Icon />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{expand.label}</TooltipContent>
      </Tooltip>
      {!docked && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={close.label}
              className="shrink-0"
              onClick={close.run}
            >
              <close.Icon />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {close.label} <Kbd>{close.key}</Kbd>
          </TooltipContent>
        </Tooltip>
      )}
    </header>
  )
}

const CLOSE_CONTROL: Record<SurfaceMode, { label: string; Icon: typeof X; key: string }> = {
  dialog: { label: "Minimizar", Icon: ChevronDown, key: "Esc" },
  route: { label: "Cerrar", Icon: X, key: "⌘." },
  dock: { label: "Cerrar", Icon: ChevronsRight, key: "⌘." },
  sidebar: { label: "Cerrar", Icon: ChevronsRight, key: "⌘." },
}

const EXPAND_CONTROL: Record<
  SurfaceMode,
  (expanded: boolean) => { label: string; Icon: typeof Maximize2 }
> = {
  dialog: (expanded) => ({
    label: expanded ? "Reducir" : "Ampliar",
    Icon: expanded ? Minimize2 : Maximize2,
  }),
  route: () => ({ label: "Contraer", Icon: Minimize2 }),
  dock: () => ({ label: "Abrir en grande", Icon: Maximize2 }),
  sidebar: () => ({ label: "Abrir en grande", Icon: Maximize2 }),
}

function useChatHeaderControls(chatId: string) {
  const { surface, expanded, close, toggleExpand } = useAgentUi()
  return {
    docked: surface === "dock",
    expand: { ...EXPAND_CONTROL[surface](expanded), run: () => toggleExpand(chatId) },
    close: { ...CLOSE_CONTROL[surface], run: close },
  }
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
  chat: Pick<
    ChatState,
    | "proposal"
    | "approve"
    | "discard"
    | "undoable"
    | "busy"
    | "blocked"
    | "undo"
    | "live"
    | "tool"
    | "error"
    | "retryable"
    | "retry"
    | "malformed"
    | "last"
    | "resume"
  >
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

function Chat({
  provider,
  modelId,
  settings,
}: {
  provider: ProviderConfig
  modelId: string
  settings: AgentSettings
}) {
  const { surface, routeChatId, syncChatRoute, pendingDialogReset, consumeDialogReset } =
    useAgentUi()
  const chat = useAgentChat(routeChatId)
  const { messages, chatId, busy, meter, send, stop, undo, undoable, proposal, reset } = chat
  // El hilo ya está resuelto en render. El efecto solo refleja el ID definitivo en el historial.
  useEffect(() => {
    syncChatRoute(chatId)
  }, [chatId, syncChatRoute])
  const caps = provider.models.find((m) => m.id === modelId)?.caps
  const isMobile = useIsMobile()
  // Mobile: el toast con Deshacer sobrevive al Drawer (el hilo vive fuera de React en AgentChat).
  const applied = proposal?.status === "applied"
  useEffect(() => {
    if (!isMobile || !applied) return
    toast("Cambios aplicados", {
      description: undoable.join(" · "),
      duration: 8000,
      action: { label: "Deshacer", onClick: () => void undo() },
    })
    // Solo al pasar a "applied": undoable/undo cambian después sin ser un cambio nuevo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applied])
  const open = useOpenContext()
  const composer = useRef<ChatComposerHandle>(null)
  const skills = useSkills()
  function newChat() {
    composer.current?.clearDraft()
    if (busy || messages.length === 0) return
    reset()
  }
  // Otro dialog de otra nota = chat limpio (no arrastra el hilo de la nota anterior). Reabrir la
  // misma nota conserva el hilo.
  useEffect(() => {
    if (!pendingDialogReset) return
    consumeDialogReset()
    if (!busy) {
      composer.current?.clearDraft()
      reset()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingDialogReset])
  const turn = useRef<HTMLDivElement>(null)
  // Último turno = último mensaje del usuario + lo que vino después (estilo ChatGPT).
  const lastUser = messages.findLastIndex((m) => m.role === "user")
  const column = surface === "route" ? "mx-auto w-full max-w-3xl" : ""
  // Al enviar (o abrir un chat) el turno sube arriba; la respuesta crece hacia abajo sin arrastrar
  // el scroll, como ChatGPT.
  useEffect(() => {
    turn.current?.scrollIntoView({ block: "start" })
  }, [lastUser, chatId])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChatHeader chat={chat} onSelect={chat.openChat} onNew={newChat} />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className={`flex min-h-0 flex-1 flex-col gap-3 px-4 py-3 ${column}`}>
          {messages.length === 0 && (
            <div className="flex flex-1 flex-col justify-end gap-2 pb-2">
              <h3 className="text-lg font-medium">¿En qué te ayudo?</h3>
              <p className="text-sm text-muted-foreground">
                Pedime que explore tus notebooks, notas y hábitos. Si quiero cambiar algo, te lo
                propongo y vos aprobás o descartás.
              </p>
              <div className="flex flex-col">
                {skills.slice(0, 4).map((s) => (
                  <Button
                    key={s.name}
                    variant="ghost"
                    onClick={() => composer.current?.fill(`/${s.name} `)}
                    className="h-auto justify-start gap-3 rounded-lg px-2 py-2 text-left text-sm font-normal"
                  >
                    <span className="truncate">{s.description || s.name}</span>
                    <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">
                      /{s.name}
                    </span>
                  </Button>
                ))}
              </div>
            </div>
          )}
          <Thread key={chatId} messages={messages} busy={busy} to={Math.max(lastUser, 0)} />
          {/* min-h-full: el turno ocupa al menos el alto visible, así el mensaje enviado puede
              subir arriba con espacio libre debajo para la respuesta. */}
          <div
            ref={turn}
            className={cn(
              "flex shrink-0 scroll-mt-3 flex-col gap-3",
              messages.length > 0 && "min-h-full pb-16",
            )}
          >
            <Thread key={chatId} messages={messages} busy={busy} from={Math.max(lastUser, 0)} />
            <TurnFeedback chat={chat} context={open} />
          </div>
        </div>
      </div>
      <ChatComposer
        ref={composer}
        open={open}
        skills={skills}
        caps={caps}
        messages={messages}
        busy={busy}
        settings={settings}
        active={{ provider, modelId }}
        meter={meter}
        className={column}
        onSend={(text, context, attachments) => void send(text, context, attachments)}
        onStop={stop}
        onNewChat={newChat}
      />
    </div>
  )
}

function AgentSetup() {
  const { surface, openSettings, close } = useAgentUi()

  return (
    <Empty className="min-h-0 justify-center-safe overflow-y-auto">
      <EmptyHeader>
        <Bot className="size-6 text-muted-foreground" />
        <EmptyTitle>Sin Proveedor</EmptyTitle>
        <EmptyDescription>
          Configurá un Proveedor (Anthropic, OpenRouter o uno compatible con OpenAI) para hablar con
          el Agente. Las keys viven solo en este navegador.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={openSettings}>Configurar Proveedor</Button>
        <Button variant="ghost" onClick={close}>
          {surface === "dialog" ? "Minimizar" : "Cerrar"}
        </Button>
      </EmptyContent>
    </Empty>
  )
}

// Contenido del Agente (sidebar propio o pestaña del notebook). Es el chunk lazy: el AI SDK
// baja recién la primera vez que se abre.
export default function AgentPanel() {
  const { settings, active } = useAgentSettings()
  if (!active) return <AgentSetup />
  return <Chat provider={active.provider} modelId={active.modelId} settings={settings} />
}
