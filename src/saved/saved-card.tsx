import { Check, Link2, RotateCcw, Trash2 } from "lucide-react"
import { relativeDay } from "@/core/lib/day"
import { Button } from "@/core/ui/button"
import { Card } from "@/core/ui/card"
import type { SavedItem } from "@/core/types/database"
import { savedLink, savedName } from "@/saved/links"

// El link o el botón cubre la tarjeta entera; las acciones van por encima.
const COVER =
  "cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"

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

  return (
    <Card className="group relative h-full gap-3 p-4 transition-colors duration-150 ease-out hover:bg-sunken dark:hover:bg-muted">
      {item.image && (
        <img
          src={item.image}
          alt=""
          loading="lazy"
          className="-mx-4 h-40 w-[calc(100%+(--spacing(8)))] max-w-none bg-muted object-cover object-top"
        />
      )}
      {link ? (
        <a href={link.href} target="_blank" rel="noopener noreferrer" className={COVER}>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Link2 className="size-3.5 shrink-0" />
            <span className="truncate">{link.host}</span>
          </span>
          {link.label && (
            <span className="mt-1 line-clamp-3 text-base leading-snug font-medium wrap-anywhere">
              {link.label}
            </span>
          )}
        </a>
      ) : (
        <button
          type="button"
          onClick={onOpen}
          aria-label={item.text ? undefined : "Ver imagen"}
          className={COVER}
        >
          {item.text && (
            <span
              className={`${item.image ? "line-clamp-2" : "line-clamp-5"} text-base leading-snug wrap-anywhere whitespace-pre-line`}
            >
              {item.text}
            </span>
          )}
        </button>
      )}
      <div className="mt-auto flex h-7 items-center gap-1 text-xs text-muted-foreground">
        <span className="mr-auto font-mono">{relativeDay(item.created_at)}</span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Borrar ${name}`}
          title="Borrar"
          onClick={onDelete}
          className="relative opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 max-md:size-10 pointer-coarse:opacity-100"
        >
          <Trash2 />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={seen ? `Volver a pendientes ${name}` : `Marcar como visto ${name}`}
          title={seen ? "Volver a pendientes" : "Marcar como visto"}
          onClick={onSeen}
          className="relative max-md:size-10"
        >
          {seen ? <RotateCcw /> : <Check />}
        </Button>
      </div>
    </Card>
  )
}
