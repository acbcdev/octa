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
import { useIsMobile } from "@/core/hooks/use-mobile"
import { cn } from "@/core/lib/utils"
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
import { useAgentUi, type SurfaceMode } from "@/agent/agent-ui-context"
import { ChatComposer, type ChatComposerHandle } from "@/agent/chat-composer"
import { useSkills } from "@/agent/use-skills"
import { ChatThread } from "@/agent/chat-thread"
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
  const column = surface === "route" ? "mx-auto w-full max-w-3xl" : ""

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
          <ChatThread chat={chat} context={open} />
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
