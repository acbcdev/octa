import { useEffect, useMemo, useRef, useState } from "react"
import { Globe, Layers } from "lucide-react"
import { toast } from "sonner"
import { IconPicker } from "@/core/components/icon"
import { useCreateNotebook, useNotebooks, useUpdateNotebook } from "@/notebooks/notebooks.api"
import { FieldPill } from "@/core/ui/field-pill"
import { Button } from "@/core/ui/button"
import { Kbd } from "@/core/ui/kbd"
import type { Notebook } from "@/core/types/database"

export function useNotebookFieldSuggestions() {
  const { data: notebooks = [] } = useNotebooks()
  return useMemo(() => {
    const uniq = (field: "source" | "area") => [
      ...new Set(notebooks.map((c) => c[field]).filter((v): v is string => !!v)),
    ]
    return { sourceOptions: uniq("source"), areaOptions: uniq("area") }
  }, [notebooks])
}

// Alta/edición inline (prototipo notebook-form, reemplaza al NotebookForm modal): la card vive en
// la grilla —o arriba de la tabla— en el lugar donde queda el notebook. Sin overlay. Editar desde
// adentro de un notebook es el header inline (NotebookHeader), no esto.
export function NotebookEditCard({
  notebook,
  onClose,
}: {
  notebook: Notebook | null
  onClose: () => void
}) {
  const create = useCreateNotebook()
  const update = useUpdateNotebook()
  const { sourceOptions, areaOptions } = useNotebookFieldSuggestions()
  const ref = useRef<HTMLFormElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(notebook?.name ?? "")
  const [icon, setIcon] = useState(notebook?.icon ?? null)
  const [source, setSource] = useState(notebook?.source ?? "")
  const [area, setArea] = useState(notebook?.area ?? "")

  // `?new=1` (sidebar, N global) llega al home con la lista embebida abajo de Repaso: la card
  // puede nacer fuera de la vista.
  // Llaves: en Chrome scrollIntoView devuelve una Promise y React la tomaría como cleanup.
  useEffect(() => {
    nameInput.current?.focus({ preventScroll: true })
    ref.current?.scrollIntoView({ block: "nearest" })
  }, [])

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const fields = { name, icon, source: source || null, area: area || null }
    if (notebook) {
      // Parcial: estado y fechas no se tocan desde acá.
      update.mutate({ ...fields, id: notebook.id }, { onSuccess: onClose })
      return
    }
    // En alta arranca hoy: con `started_at` null va al final de 'Recientes' (nulls last) y no se
    // ve. 'sv' = fecha local YYYY-MM-DD (toISOString usaría UTC y desde las 22:00 daría ayer).
    const started_at = new Date().toLocaleDateString("sv")
    create.mutate(
      { ...fields, status: "active", started_at, finished_at: null },
      {
        // Con búsqueda, filtro o en otra página el nuevo no aparece en la grilla: el toast confirma.
        onSuccess: () => {
          toast.success("Notebook creado")
          onClose()
        },
      },
    )
  }

  return (
    <form
      ref={ref}
      onSubmit={submit}
      // Los eventos de React burbujean a través de portales: un Esc dentro del popover del
      // IconPicker llegaría acá y cerraría la card entera. Solo cuenta el Esc de la propia card.
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented) return
        if (!ref.current?.contains(e.target as Node)) return
        onClose()
      }}
      // data-hotkeys-block: useSafeHotkeys no dispara atajos de la lista/Repaso con foco acá
      // (Enter/Backspace sobre el botón del ícono no son "form tags" para react-hotkeys-hook).
      data-hotkeys-block
      className="flex animate-in flex-col gap-4 rounded-xl bg-card p-5 ring-2 ring-ring/40 duration-150 ease-out fade-in-0 zoom-in-98 motion-reduce:animate-none"
    >
      <div className="flex items-center gap-3">
        <IconPicker
          icon={icon}
          onChange={setIcon}
          className="-ml-1.5 size-8 shrink-0 rounded-md bg-transparent [&_span]:size-5! [&_span]:text-lg! [&_svg]:size-5!"
        />
        <input
          aria-label="Nombre"
          ref={nameInput}
          required
          autoComplete="off"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nombre del notebook"
          className="min-w-0 flex-1 bg-transparent text-base font-medium outline-none placeholder:text-muted-foreground/60 max-md:text-md"
        />
      </div>
      <div className="-ml-3 flex flex-wrap items-center gap-1">
        <FieldPill
          id={`${notebook?.id ?? "new"}-source`}
          value={source}
          onChange={setSource}
          options={sourceOptions}
          placeholder="Fuente"
          icon={<Globe />}
        />
        <FieldPill
          id={`${notebook?.id ?? "new"}-area`}
          value={area}
          onChange={setArea}
          options={areaOptions}
          placeholder="Área"
          icon={<Layers />}
        />
      </div>
      {/* Teclado: hints. Touch no tiene Esc ni Enter a mano: botones. */}
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground pointer-coarse:hidden">
        <Kbd>↵</Kbd> {notebook ? "guardar" : "crear"}
        <Kbd className="ml-2">esc</Kbd> cancelar
      </p>
      <div className="hidden grid-cols-2 gap-2 pointer-coarse:grid">
        <Button type="button" variant="ghost" block onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" block>
          {notebook ? "Guardar" : "Crear"}
        </Button>
      </div>
    </form>
  )
}
