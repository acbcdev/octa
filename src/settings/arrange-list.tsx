import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { flushSync } from "react-dom"
import { GripVertical, type LucideIcon } from "lucide-react"
import type { Entry } from "@/core/hooks/use-sidebar-prefs"
import { Button } from "@/core/ui/button"
import { Switch } from "@/core/ui/switch"
import { cn } from "@/core/lib/utils"

const STEP: Partial<Record<string, number>> = { ArrowUp: -1, ArrowDown: 1 }

// Lista para mostrar/ocultar y ordenar: se arrastra desde el asa (mouse o dedo) o con ↑/↓ en ella.
export function ArrangeList<Id extends string>({
  label,
  entries,
  meta,
  onChange,
}: {
  label: string
  entries: Entry<Id>[]
  meta: Record<Id, { label: string; icon?: LucideIcon }>
  onChange: (entries: Entry<Id>[]) => void
}) {
  const list = useRef<HTMLUListElement>(null)
  const [dragging, setDragging] = useState<Id | null>(null)
  const [announcement, setAnnouncement] = useState("")

  const move = (id: Id, to: number) => {
    const from = entries.findIndex((e) => e.id === id)
    if (from < 0 || to === from || to < 0 || to >= entries.length) return
    onChange(entries.toSpliced(from, 1).toSpliced(to, 0, entries[from]))
    setAnnouncement(`${meta[id].label}, ${to + 1} de ${entries.length}`)
  }

  const onPointerMove = (e: PointerEvent) => {
    if (!dragging || !list.current) return
    const bottoms = [...list.current.children].map((row) => row.getBoundingClientRect().bottom)
    const over = bottoms.findIndex((bottom) => e.clientY < bottom)
    move(dragging, over < 0 ? entries.length - 1 : over)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, id: Id, index: number) => {
    const step = STEP[e.key]
    if (!step) return
    e.preventDefault()
    const handle = e.currentTarget
    // Reordenar mueve el nodo en el DOM y le saca el foco: se devuelve para seguir moviendo.
    flushSync(() => move(id, index + step))
    handle.focus()
  }

  const stop = () => setDragging(null)

  return (
    <>
      {/* La captura va en la lista y no en el asa: el asa cambia de lugar mientras se arrastra.
          data-vaul-no-drag: en mobile Ajustes es un drawer y el gesto lo cerraría. */}
      <ul
        ref={list}
        aria-label={label}
        data-vaul-no-drag
        className="divide-y"
        onPointerMove={onPointerMove}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
      >
        {entries.map(({ id, visible }, i) => {
          const { label: name, icon: Icon } = meta[id]
          return (
            <li
              key={id}
              className={cn("flex h-12 items-center gap-2", dragging === id && "bg-muted")}
            >
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Mover ${name}`}
                className="cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
                onKeyDown={(e) => onKeyDown(e, id, i)}
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  setDragging(id)
                  list.current?.setPointerCapture(e.pointerId)
                }}
              >
                <GripVertical />
              </Button>
              <label
                className={cn(
                  "flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-sm font-medium",
                  !visible && "text-muted-foreground",
                )}
              >
                {Icon && <Icon className="size-4 shrink-0" />}
                <span className="flex-1 truncate">{name}</span>
                <Switch
                  aria-label={name}
                  checked={visible}
                  onCheckedChange={(on) =>
                    onChange(entries.map((e) => (e.id === id ? { id, visible: on } : e)))
                  }
                />
              </label>
            </li>
          )
        })}
      </ul>
      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
    </>
  )
}
