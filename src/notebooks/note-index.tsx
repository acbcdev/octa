import { useEffect, useRef, useState } from "react"
import type { NoteRef } from "@/core/store/types"
import { useNavigate } from "react-router-dom"
import { Search } from "lucide-react"
import { NoteActions } from "@/notes/note-actions"
import { Kbd } from "@/core/ui/kbd"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import { useSafeHotkeys } from "@/core/lib/hooks/use-safe-hotkeys"
import { daysSince } from "@/core/lib/day"
import type { ReadStats } from "@/core/store/derive"
import { cn } from "@/core/lib/utils"
import { store } from "@/core/store"

// Variant E ("UI Octa", .scratch/sidebar-redesign): el título usa todo el ancho de la fila;
// frescura y menú viven en una pastilla absoluta al pie derecho que los tapa (bg-inherit: siempre
// matchea el bg de la fila, transparente/muted/activo) — el título gana ancho cuando no hay rótulo.
// `shrink-0`: la lista es un flex-col que scrollea — sin esto, con muchas notas el browser achica
// las filas para que entren en vez de scrollear. Hover a media intensidad: el activo es el único sólido.
const NOTE_ROW =
  "group/note flex h-8 shrink-0 items-center rounded-lg px-2.5 max-md:h-12 max-md:text-base text-sm text-fg-secondary hover:bg-muted/50 data-[active=true]:bg-muted data-[active=true]:text-foreground"

// Frescura por nota: el rótulo y su color. ≤7d verde (recién repasada), ≥30d amarillo (se está
// enfriando), null = nunca repasada → celda vacía (sin ruido). El repaso vive en Home/Repaso:
// el sidebar sólo diagnostica.
function freshness(last: string | null | undefined, now = new Date()) {
  const d = daysSince(last, now)
  if (d === null) return null
  return {
    label: `hace ${d}d`,
    cls: d <= 7 ? "text-signal" : d >= 30 ? "text-warning" : "text-muted-foreground",
    dot: d <= 7 ? "bg-signal" : d >= 30 ? "bg-warning" : "bg-muted-foreground",
  }
}

// Búsqueda + lista del índice. El filtro (`q`) vive acá: teclear re-renderiza solo esto, no el
// notebook entero. Renombrar y confirmar borrado son modos exclusivos de UNA fila (`mode`).
// `visibleIds` le cuenta al padre qué filas se ven, para que alt+J/K salte solo entre ellas.
export function NoteIndex({
  notebookId,
  notes,
  stats,
  selectedId,
  visibleIds,
  onSelect,
  onRename,
}: {
  notebookId: string
  notes: NoteRef[]
  stats: ReadStats
  selectedId: string | undefined
  visibleIds: React.RefObject<string[] | null>
  onSelect: (n: { id: string }) => void
  onRename: (n: { id: string; title: string }, value: string) => void
}) {
  const navigate = useNavigate()
  const [q, setQ] = useState("")
  const [mode, setMode] = useState<{ type: "rename" | "confirm"; id: string } | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  // Filtro de búsqueda del índice: por título, en cliente (el snapshot ya trae los títulos).
  const visible = q
    ? notes.filter((n) => (n.title || "(sin título)").toLowerCase().includes(q.toLowerCase()))
    : notes
  useEffect(() => {
    visibleIds.current = visible.map((n) => n.id)
  }, [visible, visibleIds])
  useEffect(() => () => void (visibleIds.current = null), [visibleIds])
  useSafeHotkeys(
    // "slash", no "/": la lib matchea por e.code (ver comentario en notebooks.tsx).
    "slash",
    () => searchRef.current?.focus(),
    { preventDefault: true },
  )
  const noMatch = q !== "" && visible.length === 0
  return (
    <>
      <div className="shrink-0 px-4 pb-1">
        {/* Mismo campo que "Buscar notebook…" (notebook-toolbar): ring sutil en vez del borde de
                InputGroup, y el `/` se va al enfocar o con texto. */}
        <label className="chip group flex items-center gap-2 px-3 max-md:h-11 focus-within:ring-border-strong">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            ref={searchRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (q) setQ("")
                searchRef.current?.blur()
              }
            }}
            placeholder="Buscar nota…"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground max-md:text-md"
          />
          {!q && <Kbd className="group-focus-within:hidden max-md:hidden">/</Kbd>}
        </label>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-1.5 pb-2">
        {visible.map((n) => {
          const f = freshness(stats?.byNote.get(n.id)?.last)
          return (
            <div key={n.id} data-active={n.id === selectedId} className={NOTE_ROW}>
              {mode?.type === "rename" && mode.id === n.id ? (
                <input
                  autoFocus
                  defaultValue={n.title}
                  aria-label="Renombrar nota"
                  onFocus={(e) => e.currentTarget.select()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur()
                    if (e.key === "Escape") {
                      e.currentTarget.value = n.title // blur guarda: igualar el valor = no-op
                      e.currentTarget.blur()
                    }
                  }}
                  onBlur={(e) => {
                    setMode(null)
                    onRename(n, e.currentTarget.value)
                  }}
                  className="min-w-0 flex-1 bg-transparent outline-none"
                />
              ) : (
                <button
                  onClick={() => onSelect(n)}
                  onDoubleClick={() => setMode({ type: "rename", id: n.id })}
                  className="flex min-w-0 flex-1 items-center rounded-lg text-left"
                >
                  <span className="mr-3 w-5 shrink-0 text-2xs text-muted-foreground tabular-nums md:hidden">
                    {notes.indexOf(n) + 1}
                  </span>
                  <span className="truncate">{n.title || "(sin título)"}</span>
                </button>
              )}
              {/* Frescura como dot (el rótulo "hace 94d" en cada fila era ruido y le robaba ancho
                      al título); el detalle va en el tooltip del dot, con hit area de 20px. El ⋯
                      aparece a la izquierda en hover: el dot queda fijo en el borde. En el flujo (no absoluto): el título se encoge y su
                      `truncate` pone el `…` antes en vez de quedar tapado. */}
              <div className="flex shrink-0 items-center">
                <span className="hidden group-focus-within/note:grid group-has-[[aria-expanded=true]]/note:grid group-hover/note:grid">
                  <NoteActions
                    note={n}
                    // El índice lista refs sin content: se pide la nota entera recién al
                    // copiar/exportar — igual que el editor, que es el único que la necesita.
                    content={() => store.note(n.id).then((full) => full.content)}
                    hideNotebook
                    onRename={() => setMode({ type: "rename", id: n.id })}
                    confirming={mode?.type === "confirm" && mode.id === n.id}
                    onConfirmingChange={(open) =>
                      setMode(open ? { type: "confirm", id: n.id } : null)
                    }
                    onDeleted={() => navigate(`/notebook/${notebookId}`)}
                  />
                </span>
                {f && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span
                        aria-label={`Repasada ${f.label}`}
                        className="-mr-1.5 grid size-5 place-items-center"
                      >
                        <i className={cn("size-1.5 rounded-dot", f.dot)} />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      Repasada <span className={cn("font-mono", f.cls)}>{f.label}</span>
                    </TooltipContent>
                  </Tooltip>
                )}
              </div>
            </div>
          )
        })}
        {/* Búsqueda sin match: sin esto la lista quedaba en blanco y parecía rota. */}
        {noMatch && (
          <div className="flex h-8 items-center gap-2 px-2.5 text-sm text-muted-foreground">
            <span className="truncate">Ninguna nota con “{q}”</span>
            <Kbd className="ml-auto max-md:hidden">Esc</Kbd>
          </div>
        )}
      </div>
    </>
  )
}
