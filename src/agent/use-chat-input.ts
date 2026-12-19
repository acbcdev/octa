import { useEffect, useReducer, type RefObject } from "react"
import { useAgentUi } from "@/agent/agent-ui"
import { addPicked, type Picked } from "@/core/agent/attachments"
import { usePickRef } from "@/agent/attach-menu"

// Input del chat: texto, caret, adjuntos y chip de contexto se mueven juntos. `ctxId` es la nota
// abierta con la que se calculó `chipOff`: el chip quitado vuelve al cambiar lo abierto (es
// contexto por turno, no preferencia).
type PickedItem = Picked & { id: string }
const identify = (p: Picked): PickedItem => ({ ...p, id: crypto.randomUUID() })

type State = {
  draft: string
  caret: number
  picked: PickedItem[]
  chipOff: boolean
  ctxId?: string
}
type Action =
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

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case "type":
      return { ...s, draft: a.draft, caret: a.caret }
    case "caret":
      return { ...s, caret: a.caret }
    case "fill":
      return { ...s, draft: a.text, caret: a.text.length }
    case "cut":
      return { ...s, draft: s.draft.slice(0, a.from) + s.draft.slice(a.to) }
    case "pick":
      return { ...s, picked: a.items.reduce((items, item) => addPicked(items, item), s.picked) }
    case "unpick":
      return { ...s, picked: s.picked.filter((p) => p.id !== a.id) }
    case "chipOff":
      return { ...s, chipOff: true }
    case "context":
      return { ...s, ctxId: a.id, chipOff: false }
    case "clearDraft":
      return { ...s, draft: "" }
    case "sent":
      return { ...s, draft: "", picked: [] }
  }
}

export function useChatInput(openId: string | undefined, input: RefObject<HTMLElement | null>) {
  const [s, dispatch] = useReducer(reducer, openId, (ctxId): State => {
    return { draft: "", caret: 0, picked: [], chipOff: false, ctxId }
  })
  if (s.ctxId !== openId) dispatch({ type: "context", id: openId })

  // "Preguntar a la IA" desde el editor: el adjunto pendiente se consume una vez y enfoca el input.
  const { pending, clearPending } = useAgentUi()
  useEffect(() => {
    if (!pending.length) return
    dispatch({ type: "pick", items: pending.map(identify) })
    clearPending()
    input.current?.focus()
  }, [pending, clearPending, input])

  const pick = (p: Picked) => dispatch({ type: "pick", items: [identify(p)] })
  const pickRef = usePickRef(pick)
  return {
    draft: s.draft,
    caret: s.caret,
    picked: s.picked,
    chipOff: s.chipOff,
    pickRef,
    type: (draft: string, caret: number) => dispatch({ type: "type", draft, caret }),
    setCaret: (caret: number) => dispatch({ type: "caret", caret }),
    // Elegir un skill (menú o estado vacío) solo escribe `/nombre `: los argumentos van después.
    fill(text: string) {
      dispatch({ type: "fill", text })
      input.current?.focus()
    },
    cut: (from: number, to: number) => dispatch({ type: "cut", from, to }),
    pick,
    unpick: (id: string) => dispatch({ type: "unpick", id }),
    dropChip: () => dispatch({ type: "chipOff" }),
    clearDraft: () => dispatch({ type: "clearDraft" }),
    sent: () => dispatch({ type: "sent" }),
  }
}
