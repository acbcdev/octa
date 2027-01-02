import { useRef, useState, type ReactNode, type Ref } from "react"
import { useSearchParams } from "react-router-dom"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { NotebookCardsSkeleton } from "@/shell/skeletons"
import { useIsMobile } from "@/core/hooks/use-mobile"
import { forceLoading } from "@/core/lib/sample"
import { NotebookCard } from "@/notebooks/notebook-card"
import { NotebookEditCard } from "@/notebooks/notebook-edit-card"
import { NotebookEmpty } from "@/notebooks/notebook-empty"
import { NotebookPagination } from "@/notebooks/notebook-pagination"
import { NotebookTable } from "@/notebooks/notebook-table"
import { NotebookToolbar } from "@/notebooks/notebook-toolbar"
import { useDeleteNotebook } from "@/notebooks/notebooks.api"
import { useNotebookList } from "@/notebooks/use-notebook-list"
import type { Notebook, NotebookRow } from "@/core/types/database"

// Pantalla Notebooks (screen 2) como database view del diseño: buscar, filtrar por estado, ordenar,
// y alternar tabla / tarjetas. Búsqueda, filtro, orden, paginado, clamping y atajos viven en
// `useNotebookList`.
// hotkeys: embebida en Repaso las teclas de la lista se prenden sólo cuando Review se las cede.
export function Notebooks({
  embed,
  hotkeys = !embed,
  ref,
}: {
  embed?: boolean
  hotkeys?: boolean
  ref?: Ref<HTMLDivElement>
}) {
  const [params, setParams] = useSearchParams()
  const del = useDeleteNotebook()
  const isMobile = useIsMobile()

  const [view, setView] = useState<"tabla" | "tarjetas">("tarjetas")
  const [editing, setEditing] = useState<Notebook | null>(null)
  // El nombre con el que arranca el alta: lo buscado, si se creó desde ahí.
  const [newName, setNewName] = useState("")
  // `?new=1` derivado y no como estado inicial: si ya estás en el home, el link del sidebar
  // sólo cambia la URL (no remonta) y el form tiene que abrirse igual.
  const form = editing ?? (params.get("new") ? "new" : null)
  const [confirmingDelete, setConfirmingDelete] = useState<NotebookRow | null>(null)

  function openNew(name = "") {
    setEditing(null)
    setNewName(name)
    setParams({ new: "1" }, { replace: true })
  }

  const list = useNotebookList({
    hotkeys,
    isMobile,
    formOpen: form !== null,
    onNew: () => openNew(),
    onEdit: setEditing,
    onDelete: setConfirmingDelete,
  })

  // Mobile: cambiar de página deja el scroll al fondo (la paginación está abajo) → volver arriba de la
  // lista, con el header metido bajo la barra (scroll-mt-5).
  const headRef = useRef<HTMLDivElement>(null)
  function goToPage(p: number) {
    list.goToPage(p)
    if (isMobile) headRef.current?.scrollIntoView({ block: "start" })
  }

  function close() {
    setEditing(null)
    setNewName("")
    if (params.get("new")) setParams({}, { replace: true })
  }

  // En Hoy, sin ningún notebook la sección no se dibuja (add-sections.tsx).
  if (embed && !list.isLoading && !list.filtering && list.total === 0 && !form) return null

  return (
    <div
      ref={ref}
      className={embed ? "mb-8 fade-in" : "fade-in mx-auto max-w-shell px-4 pt-9 pb-16 sm:px-8"}
    >
      <div
        ref={headRef}
        data-section={embed ? "notebooks" : undefined}
        className="mb-4 flex scroll-mt-5 items-baseline gap-3"
      >
        {/* Embebido en Hoy es una sección más (h2, como Repaso/Hábitos): el h1 es de la nota. */}
        {embed ? (
          <h2 className="text-xl font-semibold tracking-tight">Notebooks</h2>
        ) : (
          <h1 className="text-2xl font-semibold tracking-tight">Notebooks</h1>
        )}
        <span className="mono-dim">
          {list.total} {list.total === 1 ? "notebook" : "notebooks"}
        </span>
      </div>

      <NotebookToolbar
        q={list.q}
        onQ={list.setQ}
        searchRef={list.searchRef}
        onSearchKey={list.onSearchKey}
        status={list.status}
        onStatus={list.changeStatus}
        sort={list.sort}
        onSort={list.changeSort}
        reverse={list.reverse}
        onReverse={list.toggleReverse}
        view={view}
        onView={setView}
        onNew={() => openNew()}
      />

      {list.isLoading || forceLoading() ? (
        <NotebookCardsSkeleton />
      ) : (
        <NotebookResults
          table={view === "tabla" && !isMobile}
          rows={list.rows}
          selected={list.selected}
          empty={
            list.filtering &&
            list.rows.length === 0 && <NotebookEmpty q={list.q.trim()} onCreate={openNew} />
          }
          form={form}
          newName={newName}
          onClose={close}
          onOpen={list.open}
          onEdit={setEditing}
          onDelete={(id) => del.mutate(id)}
        />
      )}

      {list.pages > 1 && (
        <NotebookPagination page={list.page} pages={list.pages} goToPage={goToPage} />
      )}

      {/* Borrar por teclado (Delete/Backspace sobre la fila seleccionada) — separado del
          ConfirmDelete de RowActions, que ya cubre el flujo de mouse. */}
      <ConfirmDelete
        open={confirmingDelete !== null}
        onOpenChange={(open) => !open && setConfirmingDelete(null)}
        what={confirmingDelete?.name ?? ""}
        onConfirm={() => {
          if (confirmingDelete) del.mutate(confirmingDelete.id)
        }}
      />
    </div>
  )
}

function NotebookResults({
  table,
  rows,
  selected,
  empty,
  form,
  newName,
  onClose,
  onOpen,
  onEdit,
  onDelete,
}: {
  table: boolean
  rows: NotebookRow[]
  selected: number
  empty: ReactNode
  form: Notebook | "new" | null
  newName: string
  onClose: () => void
  onOpen: (notebook: NotebookRow) => void
  onEdit: (notebook: Notebook) => void
  onDelete: (id: string) => void
}) {
  const editing = form === "new" ? null : form
  if (table) {
    return (
      <>
        {form === "new" && (
          <div className="mb-3 max-w-md">
            <NotebookEditCard notebook={null} initialName={newName} onClose={onClose} />
          </div>
        )}
        <NotebookTable
          rows={rows}
          selected={selected}
          empty={empty}
          onOpen={onOpen}
          onEdit={onEdit}
          onDelete={onDelete}
          editing={editing?.id ?? null}
          editor={editing && <NotebookEditCard notebook={editing} onClose={onClose} />}
        />
      </>
    )
  }
  return (
    <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2 @2xl:grid-cols-3">
      {form === "new" && (
        <NotebookEditCard notebook={null} initialName={newName} onClose={onClose} />
      )}
      {rows.map((c, i) =>
        editing && editing.id === c.id ? (
          <NotebookEditCard key={c.id} notebook={editing} onClose={onClose} />
        ) : (
          <NotebookCard
            key={c.id}
            notebook={c}
            active={i === selected}
            onOpen={onOpen}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ),
      )}
      {form !== "new" && empty}
    </div>
  )
}
