import { Check, FileText, Link2, RotateCcw, Trash2 } from "lucide-react"
import { relativeDay } from "@/core/lib/day"
import { Button } from "@/core/ui/button"
import type { SavedItem } from "@/core/types/database"
import { savedLink, savedName } from "@/saved/links"

// El link o el botón cubre la fila entera; las acciones van por encima.
const COVER =
  "min-w-0 flex-1 cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-ring/50"

export function SavedCard({
  item,
  onOpen,
  onSeen,
  onDelete,
}: {
  item: SavedItem
  onOpen: () => void
  onSeen: () => void
  onDelete: () => void
}) {
  const link = savedLink(item)
  const name = savedName(item)
  const seen = !!item.seen_at
  const label = link ? link.label || link.host : item.text.trim().split("\n")[0] || "Imagen"

  return (
    <div className="group relative -mx-2.5 flex items-center gap-2.5 rounded-lg border-b border-border/35 px-2.5 py-2 transition-colors duration-150 ease-out hover:border-transparent hover:bg-sunken/70 active:bg-track/60 dark:hover:bg-muted/70">
      {item.image ? (
        <img
          src={item.image}
          alt=""
          loading="lazy"
          className="h-6 w-8 shrink-0 rounded-xs bg-muted object-cover object-top"
        />
      ) : link ? (
        <Link2 className="size-3.5 shrink-0 text-muted-foreground" />
      ) : (
        <FileText className="size-3.5 shrink-0 text-muted-foreground" />
      )}

      {link ? (
        <a
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          className={`${COVER} flex items-baseline gap-2`}
        >
          <span className="truncate text-sm font-medium text-foreground">{label}</span>
          <span className="hidden shrink-0 font-mono text-2xs text-muted-foreground @min-[920px]:inline">
            {link.host}
          </span>
        </a>
      ) : (
        <button
          type="button"
          onClick={onOpen}
          aria-label={item.text ? undefined : "Ver imagen"}
          className={`${COVER} truncate text-sm font-medium text-foreground`}
        >
          {label}
        </button>
      )}

      {item.image && (
        <div className="pointer-events-none absolute bottom-full left-8 z-30 mb-2 hidden w-72 overflow-hidden rounded-xl bg-card p-1.5 opacity-0 shadow-hero ring-1 ring-border/60 transition-opacity duration-150 ease-out group-hover:opacity-100 pointer-fine:block">
          <img
            src={item.image}
            alt=""
            className="max-h-52 w-full rounded-lg object-cover object-top"
          />
        </div>
      )}

      <span className="shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
        {relativeDay(item.created_at)}
      </span>

      <div className="relative z-10 flex items-center">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Borrar ${name}`}
          title="Borrar"
          onClick={onDelete}
          className="size-7 opacity-0 transition-opacity group-hover:opacity-100 hover:text-destructive focus-visible:opacity-100 max-md:size-10 pointer-coarse:opacity-100"
        >
          <Trash2 className="size-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={seen ? `Volver a pendientes ${name}` : `Marcar como visto ${name}`}
          title={seen ? "Volver a pendientes" : "Marcar como visto"}
          onClick={onSeen}
          className="size-7 text-muted-foreground hover:text-signal max-md:size-10"
        >
          {seen ? <RotateCcw className="size-3.5" /> : <Check className="size-3.5" />}
        </Button>
      </div>
    </div>
  )
}
