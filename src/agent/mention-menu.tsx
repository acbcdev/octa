import { findMention } from "@/core/agent/attachments"
import { useState } from "react"
import { ContextList, useContextList, type ContextOption } from "@/agent/context-list"
import type { OpenContext } from "@/core/agent/prompt"

// `@` en el composer: elegir una nota, notebook o hábito la saca del texto y la adjunta (mismo
// camino que el `+`). Los skills (`/`) están pendientes: `.scratch/agent-ui-v2/`.
export function useMention(
  draft: string,
  caret: number,
  strip: (start: number, end: number) => void,
  pick: (o: ContextOption) => void,
  open: OpenContext,
  taken: string[],
) {
  const [dismissed, setDismissed] = useState<number | null>(null)
  const m = findMention(draft, caret)
  const isOpen = m !== null && dismissed !== m.start
  const list = useContextList(open, m?.query ?? "", taken)

  function choose(o: ContextOption) {
    if (!m) return
    strip(m.start, m.start + 1 + m.query.length)
    pick(o)
  }

  // true = la tecla era del menú.
  function onKeyDown(e: React.KeyboardEvent): boolean {
    return isOpen && list.onKeyDown(e, choose, () => setDismissed(m.start))
  }

  return { open: isOpen, list, choose, onKeyDown }
}

export function MentionMenu({ mention }: { mention: ReturnType<typeof useMention> }) {
  return (
    <div className="absolute right-3 bottom-full left-3 z-10 mb-1 flex h-72 flex-col overflow-hidden rounded-xl border bg-popover shadow-lg">
      <ContextList list={mention.list} onPick={mention.choose} />
      <p className="shrink-0 border-t px-3 py-1.5 text-xs text-muted-foreground max-md:hidden">
        ← → categoría · ⏎ elegir · esc cerrar
      </p>
    </div>
  )
}
