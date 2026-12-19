import { useMemo, useState } from "react"
import { FileText, Target } from "lucide-react"
import { ItemIcon } from "@/core/components/icon"
import { useSnapshot } from "@/core/lib/snapshot"
import { cn } from "@/core/lib/utils"
import type { OpenContext } from "@/core/agent/prompt"
import { rankContext, type PickKind, type RankedItem } from "@/core/agent/rank-context"

export type ContextOption = RankedItem

type Tab = PickKind | undefined
const TABS: { id: Tab; name: string }[] = [
  { id: undefined, name: "Todo" },
  { id: "nota", name: "Notas" },
  { id: "notebook", name: "Notebooks" },
  { id: "habito", name: "Hábitos" },
]
const ICON = { nota: FileText, notebook: undefined, habito: Target }

// Lo ya adjuntado (o abierto con chip) no se vuelve a ofrecer.
const optionKey = (o: { kind: PickKind; id: string }) => `${o.kind}:${o.id}`

// Estado y teclado compartidos por `@` y `+`: ↑↓ recorren, ←→ cambian de categoría (`arrows`).
export function useContextList(
  open: OpenContext,
  query: string,
  taken: string[],
  { arrows = true } = {},
) {
  const [tab, setTab] = useState<Tab>()
  const [active, setActive] = useState(0)
  const { data: snap } = useSnapshot((s) => s)
  const openId = open?.id
  const key = taken.join()
  const options = useMemo(
    () =>
      snap
        ? rankContext(snap, open, query, tab).filter((o) => !key.split(",").includes(optionKey(o)))
        : [],
    // `open` entra por id/kind: el objeto se recrea en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snap, openId, open?.kind, query, tab, key],
  )
  const cur = Math.min(active, Math.max(options.length - 1, 0))
  // Reset durante el render: query u openId nuevos → selección al primero.
  const [prevReset, setPrevReset] = useState({ query, openId })
  if (prevReset.query !== query || prevReset.openId !== openId) {
    setPrevReset({ query, openId })
    setActive(0)
  }

  // true = la tecla era del menú.
  function onKeyDown(
    e: React.KeyboardEvent,
    choose: (o: ContextOption) => void,
    close: () => void,
  ) {
    const n = options.length
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!n) return false
      setActive((cur + (e.key === "ArrowDown" ? 1 : n - 1)) % n)
    } else if (arrows && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      const i = TABS.findIndex((t) => t.id === tab)
      setTab(TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length].id)
      setActive(0)
    } else if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
      if (!options[cur]) return false
      choose(options[cur])
    } else if (e.key === "Escape") close()
    else return false
    e.preventDefault()
    return true
  }
  return { tab, setTab, options, active: cur, setActive, onKeyDown }
}
export type ContextList = ReturnType<typeof useContextList>

// Filtros + filas. El orden ya viene de `rankContext`; los hints dicen por qué está arriba.
export function ContextList({
  list,
  onPick,
}: {
  list: ContextList
  onPick: (o: ContextOption) => void
}) {
  const { tab, setTab, options, active, setActive } = list
  return (
    <>
      <div className="flex shrink-0 gap-1 p-1.5">
        {TABS.map((t) => (
          <button
            key={t.name}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setTab(t.id)
              setActive(0)
            }}
            className={cn(
              "rounded-pill px-3 py-1 text-xs transition-colors duration-150 ease-out",
              tab === t.id
                ? "bg-muted text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.name}
          </button>
        ))}
      </div>
      <div role="listbox" aria-label="Contexto" className="min-h-0 flex-1 overflow-y-auto p-1">
        {options.length === 0 && (
          <p className="px-3 py-2 text-sm text-muted-foreground">Sin resultados</p>
        )}
        {options.map((o, i) => {
          const Icon = ICON[o.kind]
          return (
            <div
              key={optionKey(o)}
              role="option"
              tabIndex={-1}
              aria-selected={i === active}
              ref={(el) => {
                if (el && i === active) el.scrollIntoView({ block: "nearest" })
              }}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onPick(o)}
              className="flex cursor-pointer items-center gap-3 rounded-menu-item px-3 py-2 text-sm aria-selected:bg-muted"
            >
              {o.kind === "nota" ? (
                <FileText className="size-4 shrink-0 text-muted-foreground" />
              ) : (
                <ItemIcon icon={o.icon} fallback={Icon} className="text-muted-foreground" />
              )}
              <span className="truncate">{o.label || "(sin título)"}</span>
              {o.hint && (
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">{o.hint}</span>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
