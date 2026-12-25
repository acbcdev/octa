import { PluginKey } from "@tiptap/pm/state"
import type { EditorState } from "@tiptap/pm/state"
import { lastSentence } from "@/core/lib/utils"
import type { AiEditTarget } from "@/core/editor/ai-edit-engine"

// Habilidades inline (Acción AI): plugin de ProseMirror con estado por meta. El preview es
// decoración, NUNCA una transacción del doc (el autosave de 800 ms lo persistiría).
export type AiState = AiEditTarget & {
  phase: "loading" | "preview" | "error"
  result?: string
  error?: string
  noProvider?: boolean
  thinking?: Live // reasoning en vivo durante "loading"
}

// Reasoning en vivo FUERA del estado de PM: una transacción por token re-armaría las
// decoraciones, y el widget de la barra (key fija por fase) no se re-pinta igual.
// Se muestra por FRASES completas (sin markdown) y como mucho una cada 1.2 s: token a token
// parpadea y no se alcanza a leer.
const STEP_MS = 1200
export type Live = {
  raw: string
  shown: string
  at: number
  subs: Set<() => void>
  push: (d: string) => void
}
export const live = (): Live => {
  const l: Live = {
    raw: "",
    shown: "",
    at: 0,
    subs: new Set(),
    push: (d) => {
      l.raw += d
      const s = lastSentence(l.raw)
      if (!s || s === l.shown || Date.now() - l.at < STEP_MS) return
      l.shown = s
      l.at = Date.now()
      l.subs.forEach((f) => f())
    },
  }
  return l
}

export const aiEditKey = new PluginKey<AiState | null>("aiEdit")

// La burbuja de formato se oculta mientras hay una Habilidad en curso.
export const aiActive = (state: EditorState) => !!aiEditKey.getState(state)
