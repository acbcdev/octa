import { toolResults } from "@/agent/tool-results"
import { useEffect, useRef, useState } from "react"
import { useMatch } from "react-router-dom"
import {
  Bot,
  Check,
  ChevronDown,
  Maximize2,
  Minimize2,
  ArrowUp,
  Square,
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
import { Textarea } from "@/core/ui/textarea"
import { Kbd } from "@/core/ui/kbd"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/core/ui/empty"
import { useSnapshot } from "@/core/lib/snapshot"
import { chatTitle, relativeDay, type Chat } from "@/core/agent/chats"
import type { OpenContext } from "@/core/agent/prompt"
import type { AgentSettings, ProviderConfig } from "@/core/agent/provider"
import { SKILL_TAG } from "@/core/agent/attachments"
import { useAgentUi } from "@/agent/agent-ui"
import { useChatInput } from "@/agent/use-chat-input"
import { useChatNavigation } from "@/agent/use-chat-route"
import { useDraftHistory } from "@/agent/use-draft-history"
import { SlashMenu } from "@/agent/slash-menu"
import { useSlash } from "@/agent/use-slash"
import { useSkills } from "@/agent/use-skills"
import { AttachMenu } from "@/agent/attach-menu"
import { takenKeys, toRef } from "@/agent/attachments"
import { ChatMarkdown } from "@/agent/chat-markdown"
import { ErrorLine } from "@/agent/error-line"
import { describeError } from "@/agent/describe-error"
import { UserMessage } from "@/agent/user-message"
import { MentionMenu, useMention } from "@/agent/mention-menu"
import { ToolBlock } from "@/agent/tool-block"
import { ReasoningBlock } from "@/agent/reasoning-block"
import { thinkingMs } from "@/core/agent/turn"
import { ProposalCard } from "@/agent/proposal-card"
import { useAgentChat } from "@/agent/use-agent-chat"
import { ApprovalPicker } from "@/agent/approval-picker"
import { ContextRing } from "@/agent/context-ring"
import { ModelPicker } from "@/agent/model-picker"
import { useAgentSettings } from "@/agent/use-provider"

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

// Título del header = trigger del historial. Bloqueado con el Agente ocupado o una Propuesta
// pendiente (cambiar de chat la perdería).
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

// El Skill de un mensaje de usuario: nombre, argumentos (lo que sigue a `/nombre` en el texto) y
// la instrucción expandida. null = mensaje sin Skill.
function invokedSkill(content: ModelMessage["content"]) {
  if (typeof content === "string") return null
  const [first, second] = content
  if (first?.type !== "text" || second?.type !== "text") return null
  const name = new RegExp(`^<${SKILL_TAG} nombre="([^"]*)">`).exec(second.text)?.[1]
  if (!name) return null
  return {
    name,
    args: first.text.replace(/^\/\S+\s*/, ""),
    instruction: second.text,
  }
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
      const parts = Array.isArray(m.content) ? m.content : []
      // El Skill invocado va como segunda parte (`userMessage`): en la UI es un ToolBlock, no texto.
      const skill = invokedSkill(m.content)
      const attached = parts.length - 1 - (skill ? 1 : 0)
      return (
        <div key={key} className="flex flex-col gap-2">
          <UserMessage>
            {typeof m.content === "string"
              ? m.content
              : parts.map((p) => (p.type === "text" ? p.text : "")).slice(0, 1)}
          </UserMessage>
          {attached > 0 && <span className="mono-dim">adjuntos: {attached}</span>}
          {skill && (
            <ToolBlock
              name={`skill_${skill.name}`}
              input={{ argumentos: skill.args }}
              result={skill.instruction}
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

function useChatHeaderControls(chatId: string) {
  const { route, back, showChat } = useChatNavigation()
  const { setOpen, dialogHost, dialogUi, setDialogUi } = useAgentUi()
  const isMobile = useIsMobile()
  const docked = !!useMatch("/notebook/:id/*") && !isMobile && !route
  // En el dialog se amplía la card sin salir de la nota.
  if (dialogHost)
    return {
      docked,
      expand: {
        label: dialogUi.wide ? "Reducir" : "Ampliar",
        Icon: dialogUi.wide ? Minimize2 : Maximize2,
        run: () => setDialogUi({ wide: !dialogUi.wide }),
      },
      close: {
        label: "Minimizar",
        Icon: ChevronDown,
        key: "Esc",
        run: () => setDialogUi({ min: true }),
      },
    }
  if (route)
    return {
      docked,
      expand: { label: "Contraer", Icon: Minimize2, run: () => back({ reopen: true }) },
      close: { label: "Cerrar", Icon: X, key: "⌘.", run: () => back({ reopen: false }) },
    }
  return {
    docked,
    expand: { label: "Abrir en grande", Icon: Maximize2, run: () => showChat(chatId) },
    close: { label: "Cerrar", Icon: ChevronsRight, key: "⌘.", run: () => setOpen(false) },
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
          onApprove={(edited) => void approve(edited)}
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
  const { route, navigate, state } = useChatNavigation()
  const routeId = route?.params.id
  const chat = useAgentChat(provider, modelId, routeId)
  const { messages, chatId, busy, meter, send, stop, undo, undoable, proposal, reset } = chat
  // El hilo ya está resuelto en render. El efecto solo refleja el ID definitivo en el historial.
  useEffect(() => {
    if (routeId && routeId !== chatId) navigate(`/chat/${chatId}`, { replace: true, state })
  }, [routeId, chatId, navigate, state])
  const caps = provider.models.find((m) => m.id === modelId)?.caps
  const isMobile = useIsMobile()
  // Mobile: el toast con Deshacer sobrevive al Drawer (el chat vive en AgentHost, no en el Drawer).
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
  const openId = open?.id
  const input = useRef<HTMLTextAreaElement>(null)
  const ci = useChatInput(openId, input)
  const { draft, caret, picked, chipOff } = ci
  // El contexto abierto que ve el turno: el chip quitado lo saca. Send, Reintentar y Continuar igual.
  const turnOpen = chipOff ? null : open
  // Lo que ya es chip (adjunto o contexto abierto) no se ofrece de nuevo en `@` ni en `+`.
  const taken = [...takenKeys(picked), ...(turnOpen ? [`${turnOpen.kind}:${turnOpen.id}`] : [])]
  const mention = useMention(
    draft,
    caret,
    ci.cut,
    (o) => void ci.pickRef(toRef(o), o.label || "(sin título)"),
    open,
    taken,
  )
  const skills = useSkills()
  function newChat() {
    ci.clearDraft()
    if (busy || messages.length === 0) return
    reset()
  }
  // Otro dialog de otra nota = chat limpio (no arrastra el hilo de la nota anterior). Reabrir la
  // misma nota conserva el hilo.
  const dialogNoteId = useAgentUi().dialogNote?.id
  const lastDialogNote = useRef(dialogNoteId)
  useEffect(() => {
    if (!dialogNoteId) return
    if (lastDialogNote.current && lastDialogNote.current !== dialogNoteId && !busy) {
      ci.clearDraft()
      reset()
    }
    lastDialogNote.current = dialogNoteId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialogNoteId])
  const slash = useSlash(draft, caret, skills, ci.fill, newChat)
  const turn = useRef<HTMLDivElement>(null)
  // Último turno = último mensaje del usuario + lo que vino después (estilo ChatGPT).
  const lastUser = messages.findLastIndex((m) => m.role === "user")
  const column = route ? "mx-auto w-full max-w-3xl" : ""
  // Al enviar (o abrir un chat) el turno sube arriba; la respuesta crece hacia abajo sin arrastrar
  // el scroll, como ChatGPT.
  useEffect(() => {
    turn.current?.scrollIntoView({ block: "start" })
  }, [lastUser, chatId])

  const history = useDraftHistory(messages, ci.fill)

  function submit() {
    const text = draft.trim()
    if (!text || busy) return
    history.reset()
    ci.sent()
    void send(
      text,
      turnOpen,
      picked.map((p) => p.attachment),
    )
  }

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
                    onClick={() => ci.fill(`/${s.name} `)}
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
            <TurnFeedback chat={chat} context={turnOpen} />
          </div>
        </div>
      </div>
      <div className="relative shrink-0 p-3">
        <div className={column}>
          {mention.open && <MentionMenu mention={mention} />}
          {slash.open && <SlashMenu slash={slash} />}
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
                      onClick={ci.dropChip}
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
                      onClick={() => ci.unpick(p.id)}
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
                history.reset()
                ci.type(e.target.value, e.target.selectionStart)
              }}
              onSelect={(e) => ci.setCaret(e.currentTarget.selectionStart)}
              onKeyDown={(e) => {
                if (mention.onKeyDown(e) || slash.onKeyDown(e)) return
                if ((e.key === "ArrowUp" || e.key === "ArrowDown") && history.recall(e)) return
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  submit()
                }
              }}
              className="max-h-40 min-h-10 resize-none rounded-none border-0 bg-transparent px-2 py-2 shadow-none focus-visible:ring-0 dark:bg-transparent"
            />
            <div className="flex items-center gap-0.5 [&_button]:max-md:h-11">
              <div className="shrink-0 [&_button]:max-md:size-11">
                <AttachMenu caps={caps} open={open} taken={taken} onPick={ci.pick} />
              </div>
              {/* min-w-0 + truncate: en el sidebar angosto los pickers se recortan, nunca empujan Enviar. */}
              <div className="flex min-w-0 flex-1 items-center [&_button]:min-w-0 [&_button]:shrink [&>*]:min-w-0">
                <ModelPicker settings={settings} active={{ provider, modelId }} />
                <ApprovalPicker />
              </div>
              <ContextRing provider={provider} modelId={modelId} meter={meter} />
              {busy ? (
                <Button
                  size="icon-sm"
                  aria-label="Detener"
                  onClick={stop}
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
    </div>
  )
}

function AgentSetup() {
  const { openSettings, dialogHost, setDialogUi, setOpen } = useAgentUi()
  const { route, back } = useChatNavigation()
  const close = () => {
    if (dialogHost) setDialogUi({ min: true })
    else if (route) back({ reopen: false })
    else setOpen(false)
  }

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
          {dialogHost ? "Minimizar" : "Cerrar"}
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
  // key: cambiar de Proveedor/modelo arranca un hilo limpio.
  return (
    <Chat
      key={`${active.provider.id}:${active.modelId}`}
      provider={active.provider}
      modelId={active.modelId}
      settings={settings}
    />
  )
}
