import { useEffect, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { ImagePlus, Plus } from "lucide-react"
import { toast } from "sonner"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { store } from "@/core/store"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { useAddSaved } from "@/saved/saved.api"

// Los tipos que acepta el bucket. Con esta lista el iPhone convierte sus HEIC a JPEG.
const IMAGES = ["image/png", "image/jpeg", "image/webp", "image/gif"]

// Campo compacto integrado en la cabecera de Ver luego: texto, link o imagen pegada.
export function SavedComposer({ onSaved }: { onSaved: () => void }) {
  const add = useAddSaved()
  const [text, setText] = useState("")
  const [uploading, setUploading] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [params, setParams] = useSearchParams()
  const asked = params.has("save")
  const hasText = text.trim().length > 0

  // `?save=1` llega desde ⌘K, también con Hoy ya abierto.
  useEffect(() => {
    if (!asked) return
    field.current?.focus()
    setParams({}, { replace: true })
  }, [asked, setParams])

  useSafeHotkeys("v", () => field.current?.focus(), { preventDefault: true })

  // Si falla, lo escrito vuelve al campo, salvo que ya haya otra cosa.
  function save(image: string | null) {
    const draft = text.trim()
    setText("")
    add.mutate(
      { id: crypto.randomUUID(), text: draft, image },
      { onError: () => setText((now) => now || draft) },
    )
    onSaved()
  }

  // Lo escrito queda como pie de la imagen, y en el campo hasta que termine de subir.
  async function saveImage(image: File) {
    if (uploading) return
    setUploading(true)
    try {
      save(await store.uploadNoteImage(image))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo subir la imagen")
    } finally {
      setUploading(false)
    }
  }

  return (
    <form
      aria-busy={uploading}
      onSubmit={(e) => {
        e.preventDefault()
        if (hasText && !uploading) save(null)
      }}
      className={cn(
        "flex items-center gap-1 rounded-pill bg-sunken/70 py-1 pr-1.5 pl-3 transition-[width,background-color,box-shadow] duration-150 ease-out hover:bg-sunken focus-within:bg-card focus-within:shadow-card focus-within:ring-3 focus-within:ring-ring/50 max-md:order-last max-md:w-full dark:bg-card/70 dark:hover:bg-card",
        hasText ? "w-80" : "w-56 focus-within:w-80",
      )}
    >
      <Plus className="size-3.5 shrink-0 text-muted-foreground" />
      <textarea
        ref={field}
        rows={1}
        value={text}
        readOnly={uploading}
        aria-label="Guardar para ver luego"
        placeholder="Link, texto o imagen"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // isComposing: ese Enter acepta la sugerencia del teclado, no guarda.
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            e.currentTarget.form!.requestSubmit()
          } else if (e.key === "Escape") e.currentTarget.blur()
        }}
        onPaste={(e) => {
          const image = [...e.clipboardData.files].find((f) => IMAGES.includes(f.type))
          // Word y Excel copian el texto y además una foto de él: ahí vale el texto.
          if (!image || e.clipboardData.getData("text/plain")) return
          e.preventDefault()
          void saveImage(image)
        }}
        className="field-sizing-content max-h-24 min-h-6 min-w-0 flex-1 resize-none bg-transparent py-0.5 text-sm leading-snug outline-none placeholder:text-muted-foreground max-md:min-h-8 max-md:py-1.5 max-md:text-md"
      />
      <input
        ref={file}
        type="file"
        accept={IMAGES.join(",")}
        aria-label="Imagen"
        className="hidden"
        onChange={(e) => {
          const image = e.target.files?.[0]
          // Sin esto, elegir dos veces la misma imagen no avisa.
          e.target.value = ""
          if (image) void saveImage(image)
        }}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Guardar una imagen"
        title="Guardar una imagen"
        disabled={uploading}
        onClick={() => file.current!.click()}
        className="size-7 text-muted-foreground hover:text-foreground max-md:size-9"
      >
        <ImagePlus
          className={cn("size-3.5", uploading && "animate-pulse motion-reduce:animate-none")}
        />
      </Button>
      {hasText && (
        <Button
          type="submit"
          variant="secondary"
          size="sm"
          disabled={uploading}
          className="h-7 px-2.5 text-xs max-md:h-9 max-md:px-3.5"
        >
          Guardar
        </Button>
      )}
    </form>
  )
}
