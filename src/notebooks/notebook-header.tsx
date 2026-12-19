import { useState } from "react"
import { Check, Globe, Layers, MoreHorizontal, Pin, RotateCcw, Trash2 } from "lucide-react"
import { IconPicker } from "@/core/components/icon"
import { useNotebookFieldSuggestions } from "@/notebooks/notebook-edit-card"
import { FieldPill } from "@/core/ui/field-pill"
import { STATUS, STATUS_DOT } from "@/notebooks/notebook-status"
import { Badge } from "@/core/ui/badge"
import { Button } from "@/core/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/core/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import { toggleNotebookDone, useUpdateNotebook } from "@/notebooks/notebooks.api"
import { togglePinnedNotebook } from "@/notebooks/pinned-notebooks"
import type { Notebook } from "@/core/types/database"
import { cn } from "@/core/lib/utils"

// Header del índice del notebook: nombre, acciones, chip de estado y progreso de repaso.
export function NotebookHeader({
  notebook,
  pinned,
  read,
  total,
  pct,
  onDelete,
}: {
  notebook: Notebook
  pinned: boolean
  read: number
  total: number
  pct: number
  onDelete: () => void
}) {
  const updateNotebook = useUpdateNotebook()
  const { sourceOptions, areaOptions } = useNotebookFieldSuggestions()
  const save = (fields: Partial<Notebook>) => updateNotebook.mutate({ id: notebook.id, ...fields })
  // Borrador del nombre: se guarda al salir (blur/Enter), no por tecla. Vacío vuelve al anterior.
  // El `key` del textarea lo resetea si el nombre cambia desde afuera (otro dispositivo, agente).
  const [name, setName] = useState(notebook.name)
  const [syncedName, setSyncedName] = useState(notebook.name)
  if (syncedName !== notebook.name) {
    setSyncedName(notebook.name)
    setName(notebook.name)
  }
  function commitName() {
    const next = name.trim()
    if (!next) return setName(notebook.name)
    if (next !== notebook.name) save({ name: next })
  }
  return (
    <>
      {/* Header "Glifo" (prototype notebook-header): ícono pelado alineado a la 1ra línea del
              nombre — sin caja, el nombre gana ancho y no se trunca. Editable inline (prototipo
              notebook-form, opción B): nombre, ícono, fuente y área se editan acá, sin dialog. */}
      <div className="shrink-0 px-4 pt-4 pb-2">
        <div className="flex items-start gap-2">
          <IconPicker
            icon={notebook.icon}
            onChange={(icon) => save({ icon })}
            className="-mt-0.5 size-7 shrink-0 rounded-md bg-transparent [&_span]:text-lg! [&_svg]:size-4.5!"
          />
          <div className="min-w-0 flex-1">
            <h1>
              <textarea
                aria-label="Nombre del notebook"
                rows={1}
                required
                value={name}
                onChange={(e) => setName(e.target.value.replace(/\n/g, ""))}
                onBlur={commitName}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    e.currentTarget.blur()
                  } else if (e.key === "Escape") {
                    setName(notebook.name)
                    e.currentTarget.blur()
                  }
                }}
                className="field-sizing-content -mx-1 w-full resize-none rounded-sm bg-transparent px-1 text-base leading-snug font-semibold tracking-tight text-balance outline-none hover:bg-foreground/5 focus:bg-foreground/5"
              />
            </h1>
            <div className="-ml-3 flex flex-wrap items-center">
              <FieldPill
                id={`${notebook.id}-source`}
                value={notebook.source ?? ""}
                onChange={(v) => save({ source: v || null })}
                options={sourceOptions}
                placeholder="Fuente"
                icon={<Globe />}
              />
              <FieldPill
                id={`${notebook.id}-area`}
                value={notebook.area ?? ""}
                onChange={(v) => save({ area: v || null })}
                options={areaOptions}
                placeholder="Área"
                icon={<Layers />}
              />
            </div>
          </div>
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="shrink-0 text-muted-foreground max-md:-mr-1.5 md:-mt-1.5"
                    aria-label="Acciones del notebook"
                  >
                    <MoreHorizontal className="size-3.5" />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>Acciones</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={() => togglePinnedNotebook(notebook.id)}>
                <Pin className={cn(pinned && "fill-current")} />
                {pinned ? "Desfijar del sidebar" : "Fijar en el sidebar"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => onDelete()}>
                <Trash2 />
                Borrar notebook
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {/* Sitio para PanelControls (fijo en la esquina): ⋯ queda pegado al grupo. */}
          <div aria-hidden className="-ml-3 w-14 shrink-0 max-md:hidden" />
        </div>
        <div className="mt-3 flex items-center gap-2.5">
          {/* El chip de estado ES el toggle cerrar/reabrir: el fin es cuando apretás, no un date
                  picker. Reabrir limpia `finished_at` (toggleNotebookDone) — si no, un notebook activo
                  quedaría con fecha de fin. Hover cambia el dot por la acción (✓/↺) en un slot fijo de
                  12px, así el chip no cambia de ancho. */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge
                asChild
                className={cn(
                  "cursor-pointer normal-case hover:bg-track",
                  STATUS[notebook.status].cls,
                )}
              >
                <button onClick={() => updateNotebook.mutate(toggleNotebookDone(notebook))}>
                  <span className="grid size-3 place-items-center">
                    <i
                      aria-hidden
                      className={cn(
                        "size-1.5 rounded-dot group-hover/badge:hidden",
                        STATUS_DOT[notebook.status],
                      )}
                    />
                    {notebook.status === "done" ? (
                      <RotateCcw className="hidden size-3 group-hover/badge:block" />
                    ) : (
                      <Check className="hidden size-3 group-hover/badge:block" />
                    )}
                  </span>
                  {STATUS[notebook.status].label}
                </button>
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              {notebook.status === "done" ? "Reabrir notebook" : "Marcar finalizado"}
            </TooltipContent>
          </Tooltip>
          {/* Rotulada: la frase dice QUÉ mide la barra (un % suelto no se entendía) y su total
                  reemplaza al chip "N notas". */}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="h-0.5 overflow-hidden rounded-dot bg-track">
              <div className="h-full bg-fg-secondary" style={{ width: `${pct}%` }} />
            </div>
            <span className="truncate text-2xs text-muted-foreground">
              {read} de {total} repasadas
            </span>
          </div>
        </div>
      </div>
    </>
  )
}
