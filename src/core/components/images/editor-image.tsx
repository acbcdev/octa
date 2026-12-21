import { useState } from "react"
import Image from "@tiptap/extension-image"
import { NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react"
import type { NodeViewProps } from "@tiptap/react"
import { ImageOff } from "lucide-react"
import { cn } from "@/core/lib/utils"
import { Skeleton } from "@/core/ui/skeleton"

// El pill visible mide 3px: fuera de él el cursor caía en la imagen (cursor-auto) y volvía a
// flecha. ::before ensancha la zona a 19px sin tocar lo visible; hereda pointer-events del
// handle, así que oculto no captura nada sobre la imagen.
const HANDLE_HIT_AREA = "before:absolute before:inset-y-0 before:-inset-x-2"

// Re-escala el height proporcional al nuevo width. Si no hay dims guardadas, nada que escalar.
function scaledHeight(newW: number, width: number | null, height: number | null): number | null {
  if (!width || !height) return null
  return Math.round((newW / width) * height)
}

// Drag-resize de imagen: listeners de window (mousemove/mouseup) + overlay de cursor.
function startImageResize(
  e: React.MouseEvent,
  startW: number,
  side: "left" | "right",
  setDragWidth: (w: number | null) => void,
  commitWidth: (w: number) => void,
) {
  e.preventDefault()
  e.stopPropagation()
  const startX = e.clientX
  const max = Math.min(900, window.innerWidth - 64)
  // Clamp inicial: imágenes importadas más anchas que el max saltaban al primer move.
  let lastW = Math.max(120, Math.min(max, startW))
  setDragWidth(startW)
  // Overlay a pantalla completa: el cursor sale del hit-test, no de la cascada. Con
  // body.style.cursor, cualquier elemento con cursor propio (la misma imagen, links,
  // botones) lo pisaba y el cursor parpadeaba a mitad del drag.
  const overlay = document.createElement("div")
  overlay.dataset.resizeOverlay = ""
  // pointer-events:auto explícito: un Dialog modal de Radix (Repaso) pone pointer-events:none
  // en body y el overlay lo heredaba — el mouse lo atravesaba y no hacía nada.
  overlay.style.cssText = "position:fixed;inset:0;z-index:9999;cursor:ew-resize;pointer-events:auto"
  document.body.append(overlay)

  const onMove = (ev: MouseEvent) => {
    // ×2: la imagen está centrada, así que cada px de width mueve el borde medio px.
    // Sin esto el handle se queda atrás del mouse.
    const delta = (ev.clientX - startX) * 2
    let nw = side === "right" ? startW + delta : startW - delta
    nw = Math.max(120, Math.min(max, nw))
    lastW = Math.round(nw)
    setDragWidth(lastW)
  }
  const onUp = () => {
    window.removeEventListener("mousemove", onMove)
    window.removeEventListener("mouseup", onUp)
    overlay.remove()
    commitWidth(lastW)
    // Soltar el override de drag: displayWidth vuelve a salir del atributo width.
    setDragWidth(null)
  }
  window.addEventListener("mousemove", onMove)
  window.addEventListener("mouseup", onUp)
}

function ResizeHandle({
  side,
  visible,
  onMouseDown,
}: {
  side: "left" | "right"
  visible: boolean
  onMouseDown: React.MouseEventHandler<HTMLDivElement>
}) {
  return (
    <div
      contentEditable={false}
      data-resize-handle={side}
      onMouseDown={onMouseDown}
      className={cn(
        "absolute top-1/2 h-12 w-[3px] -translate-y-1/2 rounded-dot bg-white shadow-md ring-1 ring-black/10 dark:bg-zinc-700 dark:ring-white/10",
        side === "left" ? "left-2" : "right-2",
        HANDLE_HIT_AREA,
        "cursor-ew-resize opacity-0 transition-opacity",
        visible
          ? "pointer-events-auto opacity-100"
          : "pointer-events-none group-hover:pointer-events-auto group-hover:opacity-100",
      )}
      aria-hidden
    />
  )
}

function useImageLoad(
  src: string,
  width: number | null,
  height: number | null,
  updateAttributes: NodeViewProps["updateAttributes"],
) {
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)

  // Reset durante el render (no en effect): evita un frame con loaded/error de la imagen anterior.
  const [prevSrc, setPrevSrc] = useState(src)
  if (src !== prevSrc) {
    setPrevSrc(src)
    setLoaded(false)
    setError(false)
  }

  const stored = width != null && height != null ? { width, height } : null

  function load(img: HTMLImageElement) {
    const w = img.naturalWidth
    const h = img.naturalHeight
    if (w && h && !stored) {
      updateAttributes({ width: width ?? w, height: h })
    }
    setLoaded(true)
  }

  return {
    stored,
    error,
    showLoader: !loaded && !error,
    imageEvents: {
      ref(el: HTMLImageElement | null) {
        if (el?.complete && el.naturalWidth > 0 && !loaded && !error) queueMicrotask(() => load(el))
      },
      onLoad: (e: React.SyntheticEvent<HTMLImageElement>) => load(e.currentTarget),
      onError() {
        setError(true)
        setLoaded(true)
      },
    },
  }
}

function ImageMedia({
  src,
  alt,
  width,
  height,
  selected,
  stored,
  error,
  showLoader,
  imageEvents,
}: {
  src: string
  alt: string | null
  width: number | null
  height: number | null
  selected: boolean
  stored: { width: number; height: number } | null
  error: boolean
  showLoader: boolean
  imageEvents: ReturnType<typeof useImageLoad>["imageEvents"]
}) {
  const aspectRatio = stored ? `${stored.width}/${stored.height}` : undefined
  const style = { width: width ? `${width}px` : undefined, maxWidth: "100%", aspectRatio }
  const visibility =
    error || showLoader
      ? stored && !error
        ? "absolute inset-0 h-full w-full opacity-0"
        : "hidden"
      : "opacity-100"
  return (
    <>
      {/* Loader: solo esqueleto, sin inner div. CLS ya reservado por wrapper. */}
      {showLoader && (
        <Skeleton
          data-testid="image-skeleton"
          // stored: absolute llena el box reservado por aspect (no CLS)
          // sin dimensiones: bloque 220px visible a ancho completo
          className={cn(
            "rounded-lg border",
            stored ? "absolute inset-0 h-full w-full" : "h-[220px] w-full min-h-[220px]",
          )}
        />
      )}

      {error && (
        <div className="flex min-h-45 w-full flex-col items-center justify-center gap-2 rounded-lg border bg-muted p-6 text-muted-foreground">
          <ImageOff className="size-6" />
          <span className="text-sm">{alt || "Imagen no disponible"}</span>
        </div>
      )}

      {/* Imagen: solo se monta visible cuando cargó o cuando tenemos dimensiones para fade.
            Mientras showLoader está activo y NO tenemos aspect, la ocultamos con hidden para
            no duplicar altura (el skeleton ya reserva 220). Con aspect la dejamos absolute
            invisible hasta el onLoad y luego hace fade. */}
      <img
        src={src}
        alt={alt ?? ""}
        width={width ?? undefined}
        height={height ?? undefined}
        loading="lazy"
        decoding="async"
        {...imageEvents}
        style={style}
        className={cn(
          "block max-w-full rounded-lg transition-opacity duration-200 cursor-auto! hover:opacity-90",
          selected && "opacity-95",
          visibility,
        )}
        draggable={false}
      />
    </>
  )
}

function ImageView({ node, selected, updateAttributes }: NodeViewProps) {
  const src = node.attrs.src as string
  const alt = node.attrs.alt as string | null
  const width = node.attrs.width as number | null
  const height = node.attrs.height as number | null
  const [dragWidth, setDragWidth] = useState<number | null>(null)
  const { error, showLoader, stored, imageEvents } = useImageLoad(
    src,
    width,
    height,
    updateAttributes,
  )
  const displayWidth = dragWidth ?? width
  const showHandles = selected || dragWidth != null

  function onMouseDown(s: "left" | "right") {
    return (e: React.MouseEvent) => {
      const img = (e.currentTarget as HTMLElement)
        .closest("[data-image-wrapper]")
        ?.querySelector("img")
      const rectW = img?.getBoundingClientRect().width ?? 0
      // Ancho RENDERIZADO primero: el width guardado puede ser el naturalWidth (ej. 1920)
      // mientras max-width:100% lo pinta a ~700 — arrancar del guardado dejaba una zona
      // muerta de cientos de px antes de que el drag se notara.
      startImageResize(e, rectW > 0 ? Math.round(rectW) : (width ?? 320), s, setDragWidth, (w) =>
        updateAttributes({
          width: w,
          // Re-escala height con el width: si no, aspectRatio queda con el height viejo
          // y la imagen se estira/achata al commitear el drag.
          ...(width && height ? { height: scaledHeight(w, width, height) } : {}),
        }),
      )
    }
  }

  // CLS: si tenemos width+height reservamos aspect exacto (CLS 0).
  // Si no, skeleton de 220px evita 0->400. Tras el primer onLoad se persiste y next render es 0 CLS.
  const wrapperStyle: React.CSSProperties = {
    width: displayWidth ? `${displayWidth}px` : stored ? `${width}px` : undefined,
    maxWidth: "100%",
    ...(stored ? { aspectRatio: `${width}/${height}` } : {}),
  }

  return (
    <NodeViewWrapper className="flex justify-center py-3">
      <div
        data-image-wrapper
        style={wrapperStyle}
        className={cn(
          "group relative inline-block max-w-full overflow-hidden rounded-lg",
          showLoader && !stored && "w-full",
        )}
      >
        <ImageMedia
          src={src}
          alt={alt}
          width={displayWidth}
          height={height}
          selected={selected}
          stored={stored}
          error={error}
          showLoader={showLoader}
          imageEvents={imageEvents}
        />

        {/* Handles: visibles siempre (incluso con skeleton) para no romper tests y permitir resize.
            Son absolute, no afectan el layout row. */}
        {!error && (
          <>
            <ResizeHandle side="left" visible={showHandles} onMouseDown={onMouseDown("left")} />
            <ResizeHandle side="right" visible={showHandles} onMouseDown={onMouseDown("right")} />
          </>
        )}
      </div>
    </NodeViewWrapper>
  )
}

export const EditorImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const w = element.getAttribute("width")
          if (w) return Number.parseInt(w, 10) || null
          const styleW = element.style.width
          if (styleW) return Number.parseInt(styleW, 10) || null
          return null
        },
        renderHTML: (attributes: { width: number | null }) => {
          if (!attributes.width) return {}
          return { width: String(attributes.width), style: `width: ${attributes.width}px` }
        },
      },
      // height solo para CLS: se persiste en onLoad y permite reservar aspect-ratio
      // antes de que la imagen decodifique en la próxima visita.
      height: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const h = element.getAttribute("height")
          if (h) return Number.parseInt(h, 10) || null
          return null
        },
        renderHTML: (attributes: { height: number | null }) => {
          if (!attributes.height) return {}
          return { height: String(attributes.height) }
        },
      },
    }
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView)
  },
})
