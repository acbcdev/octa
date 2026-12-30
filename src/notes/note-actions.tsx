import { useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  BookOpen,
  Download,
  History,
  Link2,
  Maximize2,
  MoreHorizontal,
  Copy,
  Pencil,
  Trash2,
} from "lucide-react"
import { toast } from "sonner"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { Button } from "@/core/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/core/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import { useDeleteNote, useNoteVersions, useRestoreNoteVersion } from "@/notes/notes.api"
import { focusHref } from "@/core/hooks/use-focus-mode"
import { docToNotionMarkdown, downloadMarkdown } from "@/core/lib/tiptap-markdown"
import type { Note, TiptapDoc } from "@/core/types/database"

// Menú "···" de una nota, compartido por el dialog de Repaso y la pantalla Nota — mismo patrón
// que el menú de notebook (notebook.tsx). Ninguna acción de acá lleva atajo: son de baja frecuencia
// y la convención de teclas (docs/ui-principles.md) reserva las teclas para el loop diario.
//
// `content` es un getter, no el doc: en la pantalla Nota lo que vale es el borrador en vivo
// (autosave debounced 800ms), no el `note.content` que devolvió la query. Puede ser async: el
// sidebar del notebook lista refs sin content (los pide `store.note` recién al copiar/exportar).
//
// `confirming` vive afuera porque el dialog de Repaso tiene que apagar su hotkey de Enter
// mientras el confirm está arriba (si no, Enter marca leído Y cancela a la vez).
//
// `hideNotebook`: el sidebar del cuaderno ya está en ese notebook — el ítem "Ir al notebook"
// sólo tiene sentido fuera de él (dialog de Repaso, nota standalone).
export function NoteActions({
  note,
  content,
  confirming,
  onConfirmingChange,
  onDeleted,
  hideNotebook,
  onRename,
}: {
  note: Pick<Note, "id" | "title" | "notebook_id">
  content: () => TiptapDoc | Promise<TiptapDoc>
  confirming: boolean
  onConfirmingChange: (open: boolean) => void
  onDeleted: () => void
  hideNotebook?: boolean
  // Solo el sidebar lo pasa: en el resto el título ya es editable en la propia pantalla.
  onRename?: () => void
}) {
  const navigate = useNavigate()
  const del = useDeleteNote()
  const [menuOpen, setMenuOpen] = useState(false)
  const { data: versions = [] } = useNoteVersions(note.id, menuOpen)
  const restore = useRestoreNoteVersion(note.id)
  // Radix devuelve el foco al ⋯ al cerrar: eso blurearía (y cerraría) el input de rename.
  const renamed = useRef(false)

  // "Focus": misma navegación que expandir, ya en focus mode — cruza el seam de useFocusMode
  // (visión?focus=1) sin props perforados desde las pantallas.
  function openFocused() {
    const to = note.notebook_id ? `/notebook/${note.notebook_id}/${note.id}` : `/note/${note.id}`
    navigate(focusHref(to))
  }

  async function copy(text: string, msg: string) {
    await navigator.clipboard.writeText(text)
    toast.success(msg)
  }

  const title = note.title || "(sin título)"
  const href = `${location.origin}${note.notebook_id ? `/notebook/${note.notebook_id}/${note.id}` : `/note/${note.id}`}`

  return (
    <>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Acciones de la nota">
                <MoreHorizontal className="size-3.5" />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>Acciones</TooltipContent>
        </Tooltip>
        <DropdownMenuContent
          align="end"
          className="w-52"
          onCloseAutoFocus={(e) => {
            if (renamed.current) e.preventDefault()
            renamed.current = false
          }}
        >
          <DropdownMenuItem onSelect={openFocused}>
            <Maximize2 />
            Focus
          </DropdownMenuItem>
          {!hideNotebook && (
            <DropdownMenuItem
              disabled={!note.notebook_id}
              onSelect={() => navigate(`/notebook/${note.notebook_id}`)}
            >
              <BookOpen />
              Ir al notebook
            </DropdownMenuItem>
          )}
          {onRename && (
            <DropdownMenuItem
              onSelect={() => {
                renamed.current = true
                onRename()
              }}
            >
              <Pencil />
              Renombrar
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={async () => copy(docToNotionMarkdown(await content()), "Nota copiada")}
          >
            <Copy />
            Copiar
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => copy(href, "Link copiado")}>
            <Link2 />
            Copiar link
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={async () => downloadMarkdown(note.title, await content())}>
            <Download />
            Export .md
          </DropdownMenuItem>
          {versions.length > 0 && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <History />
                Restaurar versión
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {versions.map((v) => (
                  <DropdownMenuItem key={v.id} onSelect={() => restore.mutate(v.id)}>
                    {new Date(v.created_at).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => onConfirmingChange(true)}>
            <Trash2 />
            Borrar nota
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDelete
        open={confirming}
        onOpenChange={onConfirmingChange}
        what={title}
        onConfirm={() => del.mutate(note.id, { onSuccess: onDeleted })}
      />
    </>
  )
}
