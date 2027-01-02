import { createContext, useContext } from "react"
import type { Picked } from "@/core/agent/attachments"

// Abrir desde otra pantalla guarda una entrada de regreso. Cambiar de hilo en la vista
// expandida no agrega otro paso entre esa pantalla y el chat actual.
export const FROM_APP = { chatFromApp: true }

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
  // Abre el Agente con esto ya escrito en el composer, sin enviarlo.
  compose: (text: string) => void
  pendingText: string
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
  compose: noop,
  pendingText: "",
  pending: [],
  clearPending: noop,
}

export const AgentUiContext = createContext<AgentUi>(noopAgentUi)

export const useAgentUi = () => useContext(AgentUiContext)

export function useChatNavigation() {
  const { showChat, linkOptions } = useAgentUi()
  return { showChat, linkOptions }
}
