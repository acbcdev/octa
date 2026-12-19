import { mapConcurrent } from "@/core/lib/map-concurrent"
import { useRef, useState } from "react"
import { Paperclip, Plus, Search } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/core/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/ui/popover"
import { store } from "@/core/store"
import type { OpenContext } from "@/core/agent/prompt"
import { ContextList, useContextList, type ContextOption } from "@/agent/context-list"
import type { Caps } from "@/core/agent/capabilities"
import {
  readFile,
  resolveRef,
  supportsVision,
  type ContextRef,
  type Picked,
} from "@/core/agent/attachments"

// Referencia → adjunto (con toast si falla). Lo comparten el `+` y el `@` del composer.
export function usePickRef(onPick: (p: Picked) => void) {
  return async (r: ContextRef, label: string) => {
    const ref: ContextRef = { kind: r.kind, id: r.id }
    try {
      onPick({ label, attachment: await resolveRef(store, ref), ref })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    }
  }
}

// El `+` del composer: un picker con buscador (mismo que `@`) más archivos. Imágenes solo con visión.
export function AttachMenu({
  caps,
  open,
  taken,
  onPick,
}: {
  caps?: Caps
  open: OpenContext
  taken: string[]
  onPick: (p: Picked) => void
}) {
  const searchInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [on, setOn] = useState(false)
  const [q, setQ] = useState("")
  const vision = supportsVision(caps)
  const list = useContextList(open, q, taken, { arrows: false })
  const pickRef = usePickRef(onPick)

  function close() {
    setOn(false)
    setQ("")
  }
  function choose(o: ContextOption) {
    void pickRef({ kind: o.kind, id: o.id }, o.label || "(sin título)")
    close()
  }

  async function pickFiles(files: FileList | null) {
    const batch = Array.from(files ?? [])
    if (fileInput.current) fileInput.current.value = ""
    const results = await mapConcurrent(batch, 4, async (f) => {
      try {
        return { picked: { label: f.name, attachment: await readFile(f) } }
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) }
      }
    })
    for (const result of results) {
      if (result.picked) onPick(result.picked)
      else toast.error(result.error)
    }
  }

  return (
    <>
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        accept={`text/*,.md,.csv,.json,.yml,.yaml,.ts,.tsx,.js,.jsx,.py,.sql${vision ? ",image/*" : ""}`}
        onChange={(e) => void pickFiles(e.target.files)}
      />
      <Popover open={on} onOpenChange={(o) => (o ? setOn(true) : close())}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Adjuntar">
            <Plus />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="start"
          variant="search"
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            searchInput.current?.focus()
          }}
          className="h-80 w-96 max-w-[calc(100vw-1.5rem)]"
        >
          <div className="flex shrink-0 items-center gap-2 border-b px-3">
            <Search className="size-4 text-muted-foreground" />
            <input
              ref={searchInput}
              aria-label="Buscar contexto"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => list.onKeyDown(e, choose, close)}
              placeholder="Buscar nota, notebook o hábito"
              className="h-10 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <ContextList list={list} onPick={choose} />
          <button
            type="button"
            onClick={() => {
              close()
              fileInput.current?.click()
            }}
            className="flex shrink-0 items-center gap-3 border-t px-4 py-2.5 text-left text-sm hover:bg-muted"
          >
            <Paperclip className="size-4 text-muted-foreground" />
            Archivo{vision ? " o imagen" : ""}…
            {!vision && (
              <span className="ml-auto text-xs text-muted-foreground">sin visión: solo texto</span>
            )}
          </button>
        </PopoverContent>
      </Popover>
    </>
  )
}
