import { createContext, useCallback, useContext, useReducer } from "react"
import type { Picked } from "@/core/agent/attachments"

// Estado de superficie del Agente (abierto/cerrado), compartido entre Shell (⌘., sidebar propio)
// y Notebook (pestaña "Agente" del sidebar del índice). El Agente en sí vive en `agent-panel`.
export type AgentUi = {
  open: boolean
  setOpen: (open: boolean) => void
  openSettings: () => void
  // "Preguntar a la IA": adjunto pendiente para el composer del chat activo (AgentPanel lo consume).
  ask: (p: Picked) => void
  // Nota abierta en NoteDialog: el chip de contexto del chat (la ruta no la refleja).
  dialogNote: DialogNote
  setDialogNote: (n: DialogNote) => void
  pending: Picked[]
  clearPending: () => void
  // Un modal de Radix deja el resto de la página inerte: mientras NoteDialog está abierto el
  // Agente se muestra dentro del propio dialog (`dialogHost`).
  setDialogHost: (on: boolean) => void
  dialogHost: boolean
  // Card flotante del Agente dentro del dialog: minimizada (queda el lanzador) y/o ampliada.
  dialogUi: DialogUi
  setDialogUi: (patch: Partial<DialogUi>) => void
}

export type DialogNote = { id: string; title: string } | null
export type DialogUi = { min: boolean; wide: boolean }

export const noopAgentUi: AgentUi = {
  open: false,
  setOpen: () => {},
  openSettings: () => {},
  ask: () => {},
  dialogNote: null,
  setDialogNote: () => {},
  pending: [],
  clearPending: () => {},
  setDialogHost: () => {},
  dialogHost: false,
  dialogUi: { min: false, wide: false },
  setDialogUi: () => {},
}

export const AgentUiContext = createContext<AgentUi>(noopAgentUi)

export const useAgentUi = () => useContext(AgentUiContext)

// Estado del dialog de nota en UN reducer: host/note/ui se mueven juntos (abrir arranca el
// Agente minimizado, cerrar lo resetea). Las acciones tienen identidad estable: NoteDialog las
// usa como dep de un efecto con cleanup.
type DialogState = { host: boolean; note: DialogNote; ui: DialogUi }
type DialogAction =
  | { type: "host"; on: boolean }
  | { type: "ui"; patch: Partial<DialogUi> }
  | { type: "note"; note: DialogNote }

const dialogInit: DialogState = { host: false, note: null, ui: { min: false, wide: false } }

function dialogReducer(s: DialogState, a: DialogAction): DialogState {
  if (a.type === "note") return { ...s, note: a.note }
  if (a.type === "ui") return { ...s, ui: { ...s.ui, ...a.patch } }
  // Al abrir la nota el Agente arranca minimizado (lanzador); el panel se muda al dialog.
  return { ...s, host: a.on, ui: { min: a.on, wide: false } }
}

export function useDialogState() {
  const [state, dispatch] = useReducer(dialogReducer, dialogInit)
  const setDialogHost = useCallback((on: boolean) => dispatch({ type: "host", on }), [])
  const setDialogUi = useCallback((patch: Partial<DialogUi>) => dispatch({ type: "ui", patch }), [])
  const setDialogNote = useCallback((note: DialogNote) => dispatch({ type: "note", note }), [])
  return { ...state, setDialogHost, setDialogUi, setDialogNote }
}
