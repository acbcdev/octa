import { useRef, useState, type RefObject } from "react"
import { CheckIcon, CopyIcon, ExternalLinkIcon } from "lucide-react"
import { useEventListener } from "@/core/lib/hooks/use-event-listener"
import { preventFocus } from "@/core/components/prevent-focus"

// Popover de link: hover sobre un <a> del editor → pill debajo del link con el dominio + Abrir /
// Copiar (prototipo .scratch/link-popover, variante "con dominio"). Click en el link NO abre
// (openOnClick:false): deja el cursor para editar el texto. Absoluto sobre el host (no portal:
// dentro de un Dialog de Radix el body queda con pointer-events:none). El pt-0.5 del wrapper es
// el puente del hover entre el link y el pill.
// ponytail: editar = tocar el texto; no hay input de href para marks `link` reales.
const HIDE_MS = 200
const btn =
  "grid size-6.5 place-items-center rounded-menu-item text-fg-secondary outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:bg-muted"

// Posición relativa al host: esquina inferior izquierda de la ÚLTIMA línea del link.
type Hover = { href: string; left: number; top: number }

export function LinkHover({ host }: { host: RefObject<HTMLDivElement | null> }) {
  const [hover, setHover] = useState<Hover | null>(null)
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  const cancelHide = () => window.clearTimeout(timer.current)
  const scheduleHide = () => {
    cancelHide()
    timer.current = window.setTimeout(() => setHover(null), HIDE_MS)
  }

  useEventListener(host, "mouseover", (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>(".ProseMirror a")
    if (!a || !host.current) return
    cancelHide()
    const h = host.current.getBoundingClientRect()
    const rects = a.getClientRects()
    const r = rects[rects.length - 1] ?? a.getBoundingClientRect()
    setHover({ href: a.href, left: r.left - h.left, top: r.bottom - h.top })
  })
  useEventListener(host, "mouseout", (e) => {
    if ((e.target as HTMLElement).closest(".ProseMirror a")) scheduleHide()
  })

  if (!hover) return null
  return (
    <div
      style={{ left: hover.left, top: hover.top }}
      className="absolute z-50 pt-0.5"
      onMouseEnter={cancelHide}
      onMouseLeave={scheduleHide}
    >
      <div
        role="toolbar"
        aria-label="Link"
        className="flex items-center rounded-menu border bg-popover py-0.5 pr-0.5 pl-2.5 text-fg-secondary shadow-md"
      >
        <span className="pr-2 text-sm whitespace-nowrap text-muted-foreground">
          {new URL(hover.href).hostname}
        </span>
        <span aria-hidden className="mr-0.5 h-4 w-px bg-border" />
        <button
          type="button"
          className={btn}
          aria-label="Abrir link"
          title="Abrir"
          onMouseDown={preventFocus}
          onClick={() => window.open(hover.href, "_blank", "noopener,noreferrer")}
        >
          <ExternalLinkIcon className="size-3.5" />
        </button>
        <button
          type="button"
          className={btn}
          aria-label="Copiar link"
          title="Copiar"
          onMouseDown={preventFocus}
          onClick={() => {
            void navigator.clipboard.writeText(hover.href)
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1000)
          }}
        >
          {copied ? (
            <CheckIcon className="size-3.5 text-signal" />
          ) : (
            <CopyIcon className="size-3.5" />
          )}
        </button>
      </div>
    </div>
  )
}
