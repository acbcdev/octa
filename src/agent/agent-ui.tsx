import { createContext, useCallback, useContext, useMemo, useReducer, type ReactNode } from "react"
import { useLocation, useMatch, useNavigate } from "react-router-dom"
import { useHotkeys } from "react-hotkeys-hook"
import type { Picked } from "@/core/agent/attachments"
import { useIsMobile } from "@/core/lib/hooks/use-mobile"

// Abrir desde otra pantalla guarda una entrada de regreso. Cambiar de hilo en la vista
// expandida no agrega otro paso entre esa pantalla y el chat actual.
const FROM_APP = { chatFromApp: true }

export type SurfaceMode = "sidebar" | "dock" | "dialog" | "route"
export type DialogNote = { id: string; title: string } | null
export type ChatLinkOptions = { replace: boolean; state: unknown }

// Coreografía de superficies del Agente: sidebar, dock de Notebook, tarjeta flotante en
// NoteDialog y ruta `/chat/:id`. Un único provider + comandos semánticos.
export type AgentUi = {
  surface: SurfaceMode
  open: boolean
  setOpen: (open: boolean) => void
  minimized: boolean
  expanded: boolean
  dialogNote: DialogNote
  pendingDialogReset: boolean
  consumeDialogReset: () => void
  close: () => void
  toggle: () => void
  toggleExpand: (chatId?: string) => void
  toggleMinimize: () => void
  mountDialogNote: (note: DialogNote) => void
  routeChatId: string | undefined
  linkOptions: ChatLinkOptions
  showChat: (id: string) => void
  syncChatRoute: (chatId: string) => void
  openSettings: () => void
  // "Preguntar a la IA": adjunto pendiente para el composer del chat activo (AgentPanel lo consume).
  ask: (p: Picked) => void
  pending: Picked[]
  clearPending: () => void
}

const noop = () => {}

export const noopAgentUi: AgentUi = {
  surface: "sidebar",
  open: false,
  setOpen: noop,
  minimized: false,
  expanded: false,
  dialogNote: null,
  pendingDialogReset: false,
  consumeDialogReset: noop,
  close: noop,
  toggle: noop,
  toggleExpand: noop,
  toggleMinimize: noop,
  mountDialogNote: noop,
  routeChatId: undefined,
  linkOptions: { replace: false, state: FROM_APP },
  showChat: noop,
  syncChatRoute: noop,
  openSettings: noop,
  ask: noop,
  pending: [],
  clearPending: noop,
}

export const AgentUiContext = createContext<AgentUi>(noopAgentUi)

export const useAgentUi = () => useContext(AgentUiContext)

export function useChatNavigation() {
  const { showChat, linkOptions } = useAgentUi()
  return { showChat, linkOptions }
}

type SurfaceState = {
  open: boolean
  pending: Picked[]
  dialogHost: boolean
  dialogNote: DialogNote
  dialogMin: boolean
  dialogWide: boolean
  lastDialogNoteId: string | null
  pendingDialogReset: boolean
}

const initialState: SurfaceState = {
  open: false,
  pending: [],
  dialogHost: false,
  dialogNote: null,
  dialogMin: false,
  dialogWide: false,
  lastDialogNoteId: null,
  pendingDialogReset: false,
}

type SurfaceAction =
  | { type: "open"; open: boolean }
  | { type: "toggleOpen" }
  | { type: "minimize"; on: boolean }
  | { type: "toggleMin" }
  | { type: "toggleWide" }
  | { type: "ask"; picked: Picked; surface: SurfaceMode }
  | { type: "clearPending" }
  | { type: "mountDialogNote"; note: DialogNote }
  | { type: "consumeDialogReset" }

const askTransition: Record<SurfaceMode, (s: SurfaceState) => Partial<SurfaceState>> = {
  // En dialog el sidebar se cierra (el panel único se muda al dialog); al cerrar el dialog no se
  // reabre solo — ⌘. lo recupera.
  dialog: () => ({ open: false, dialogMin: false }),
  route: () => ({}),
  dock: () => ({ open: true }),
  sidebar: () => ({ open: true }),
}

function reduceMountDialogNote(s: SurfaceState, note: DialogNote): SurfaceState {
  if (!note) {
    if (!s.dialogHost && !s.dialogNote) return s
    return { ...s, dialogHost: false, dialogNote: null, dialogMin: false, dialogWide: false }
  }
  if (s.dialogHost && s.dialogNote?.id === note.id && s.dialogNote.title === note.title) return s
  const entering = !s.dialogHost
  const switched = s.lastDialogNoteId !== null && s.lastDialogNoteId !== note.id
  return {
    ...s,
    dialogHost: true,
    dialogNote: note,
    // Al abrir la nota el Agente arranca minimizado (lanzador); el panel se muda al dialog.
    dialogMin: entering ? true : s.dialogMin,
    dialogWide: entering ? false : s.dialogWide,
    lastDialogNoteId: note.id,
    pendingDialogReset: switched ? true : s.pendingDialogReset,
  }
}

const reducers: {
  [K in SurfaceAction["type"]]: (
    s: SurfaceState,
    a: Extract<SurfaceAction, { type: K }>,
  ) => SurfaceState
} = {
  open: (s, a) => (s.open === a.open ? s : { ...s, open: a.open }),
  toggleOpen: (s) => ({ ...s, open: !s.open }),
  minimize: (s, a) => (s.dialogMin === a.on ? s : { ...s, dialogMin: a.on }),
  toggleMin: (s) => ({ ...s, dialogMin: !s.dialogMin }),
  toggleWide: (s) => ({ ...s, dialogWide: !s.dialogWide }),
  ask: (s, a) => ({
    ...s,
    ...askTransition[a.surface](s),
    pending: [...s.pending, a.picked],
  }),
  clearPending: (s) => (s.pending.length === 0 ? s : { ...s, pending: [] }),
  mountDialogNote: (s, a) => reduceMountDialogNote(s, a.note),
  consumeDialogReset: (s) => (s.pendingDialogReset ? { ...s, pendingDialogReset: false } : s),
}

function surfaceReducer(s: SurfaceState, a: SurfaceAction): SurfaceState {
  const handler = reducers[a.type] as (s: SurfaceState, a: SurfaceAction) => SurfaceState
  return handler(s, a)
}

export function AgentSurface({
  onOpenSettings,
  children,
}: {
  onOpenSettings: () => void
  children: ReactNode
}) {
  const [state, dispatch] = useReducer(surfaceReducer, initialState)
  const chatRoute = useMatch("/chat/:id")
  const inNotebook = !!useMatch("/notebook/:id/*")
  const isMobile = useIsMobile()
  const { state: routeState } = useLocation()
  const navigate = useNavigate()

  const routeChatId = chatRoute?.params.id
  const surface: SurfaceMode = state.dialogHost
    ? "dialog"
    : chatRoute
      ? "route"
      : inNotebook && !isMobile
        ? "dock"
        : "sidebar"

  const linkOptions = useMemo<ChatLinkOptions>(
    () => ({ replace: !!chatRoute, state: chatRoute ? routeState : FROM_APP }),
    [chatRoute, routeState],
  )

  const showChat = useCallback(
    (id: string) => {
      navigate(`/chat/${id}`, linkOptions)
    },
    [navigate, linkOptions],
  )

  const back = useCallback(
    (reopen: boolean) => {
      dispatch({ type: "open", open: reopen })
      if ((routeState as { chatFromApp?: boolean } | null)?.chatFromApp === true) {
        navigate(-1)
      } else {
        navigate("/", { replace: true })
      }
    },
    [navigate, routeState],
  )

  const syncChatRoute = useCallback(
    (chatId: string) => {
      if (routeChatId && routeChatId !== chatId) {
        navigate(`/chat/${chatId}`, { replace: true, state: routeState })
      }
    },
    [routeChatId, navigate, routeState],
  )

  const setOpen = useCallback((open: boolean) => dispatch({ type: "open", open }), [])
  const clearPending = useCallback(() => dispatch({ type: "clearPending" }), [])
  const mountDialogNote = useCallback(
    (note: DialogNote) => dispatch({ type: "mountDialogNote", note }),
    [],
  )
  const consumeDialogReset = useCallback(() => dispatch({ type: "consumeDialogReset" }), [])
  const toggleMinimize = useCallback(() => dispatch({ type: "toggleMin" }), [])

  const close = useCallback(() => {
    const handlers: Record<SurfaceMode, () => void> = {
      dialog: () => dispatch({ type: "minimize", on: true }),
      route: () => back(false),
      dock: () => dispatch({ type: "open", open: false }),
      sidebar: () => dispatch({ type: "open", open: false }),
    }
    handlers[surface]()
  }, [surface, back])

  const toggle = useCallback(() => {
    const handlers: Record<SurfaceMode, () => void> = {
      dialog: () => dispatch({ type: "toggleMin" }),
      route: () => back(false),
      dock: () => dispatch({ type: "toggleOpen" }),
      sidebar: () => dispatch({ type: "toggleOpen" }),
    }
    handlers[surface]()
  }, [surface, back])

  const toggleExpand = useCallback(
    (chatId?: string) => {
      const handlers: Record<SurfaceMode, () => void> = {
        dialog: () => dispatch({ type: "toggleWide" }),
        route: () => back(true),
        dock: () => {
          if (chatId) showChat(chatId)
        },
        sidebar: () => {
          if (chatId) showChat(chatId)
        },
      }
      handlers[surface]()
    },
    [surface, back, showChat],
  )

  const ask = useCallback((picked: Picked) => dispatch({ type: "ask", picked, surface }), [surface])

  // ⌘. abre/cierra el Agente (también dentro del editor).
  useHotkeys(
    "mod+period",
    () => toggle(),
    {
      enableOnFormTags: true,
      enableOnContentEditable: true,
      preventDefault: true,
    },
    [toggle],
  )

  const value = useMemo<AgentUi>(
    () => ({
      surface,
      open: state.open,
      setOpen,
      minimized: state.dialogMin,
      expanded: state.dialogWide,
      dialogNote: state.dialogNote,
      pendingDialogReset: state.pendingDialogReset,
      consumeDialogReset,
      close,
      toggle,
      toggleExpand,
      toggleMinimize,
      mountDialogNote,
      routeChatId,
      linkOptions,
      showChat,
      syncChatRoute,
      openSettings: onOpenSettings,
      ask,
      pending: state.pending,
      clearPending,
    }),
    [
      surface,
      state.open,
      setOpen,
      state.dialogMin,
      state.dialogWide,
      state.dialogNote,
      state.pendingDialogReset,
      consumeDialogReset,
      close,
      toggle,
      toggleExpand,
      toggleMinimize,
      mountDialogNote,
      routeChatId,
      linkOptions,
      showChat,
      syncChatRoute,
      onOpenSettings,
      ask,
      state.pending,
      clearPending,
    ],
  )

  return <AgentUiContext.Provider value={value}>{children}</AgentUiContext.Provider>
}
