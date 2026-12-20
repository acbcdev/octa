import { useCallback, useEffect, useReducer, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { useDebouncedCallback } from "@/core/lib/hooks/use-debounced-callback"
import { useSafeHotkeys } from "@/core/lib/hooks/use-safe-hotkeys"
import { useSaveSample } from "@/core/lib/sample"
import { PAGE_SIZE, PAGE_SIZE_MOBILE, useNotebooksPage } from "@/notebooks/notebooks.api"
import type { NotebookRow, NotebookStatus } from "@/core/types/database"

export type Sort = "recientes" | "nombre" | "rondas"

// El buscador dispara una derivación por cambio: sin debounce sería trabajo en cada tecla.
const SEARCH_DEBOUNCE = 300

type State = {
  q: string
  debouncedQ: string
  status: NotebookStatus | "todos"
  sort: Sort
  reverse: boolean
  page: number
  selected: number
}

type Action =
  | { type: "q"; q: string }
  | { type: "search" }
  | { type: "status"; status: State["status"] }
  | { type: "sort"; sort: Sort }
  | { type: "reverse" }
  | { type: "page"; page: number }
  | { type: "select"; index: number }

const INITIAL: State = {
  q: "",
  debouncedQ: "",
  status: "todos",
  sort: "recientes",
  reverse: false,
  page: 1,
  selected: 0,
}

// Cambiar filtro/orden/búsqueda vuelve a la página 1 y suelta la selección en la MISMA transición:
// la página vieja puede no existir en el resultado filtrado y la selección apuntaría a un
// notebook que ya no está. Navegar de página también suelta la selección (la fila i es otra).
const REDUCERS: {
  [K in Action["type"]]: (s: State, a: Extract<Action, { type: K }>) => State
} = {
  q: (s, a) => ({ ...s, q: a.q }),
  // Tipear y volver al mismo texto no cambia nada: no resetea página ni selección.
  search: (s) => (s.q === s.debouncedQ ? s : { ...s, debouncedQ: s.q, page: 1, selected: 0 }),
  status: (s, a) => ({ ...s, status: a.status, page: 1, selected: 0 }),
  // Elegir otro criterio vuelve a su dirección natural; la flecha la invierte.
  sort: (s, a) => ({ ...s, sort: a.sort, reverse: false, page: 1, selected: 0 }),
  reverse: (s) => ({ ...s, reverse: !s.reverse, page: 1, selected: 0 }),
  page: (s, a) => ({ ...s, page: a.page, selected: 0 }),
  select: (s, a) => ({ ...s, selected: a.index }),
}

function reducer(s: State, a: Action): State {
  return (REDUCERS[a.type] as (s: State, a: Action) => State)(s, a)
}

type UseNotebookListOptions = {
  hotkeys: boolean
  isMobile: boolean
  formOpen: boolean
  onNew: () => void
  onEdit: (notebook: NotebookRow) => void
  onDelete: (notebook: NotebookRow) => void
}

// Controlador único de la lista de Notebooks: filtros, búsqueda debounced, derivación paginada,
// clamping de página y cursor, visibilidad del cursor y todos los atajos de teclado.
export function useNotebookList({
  hotkeys,
  isMobile,
  formOpen,
  onNew,
  onEdit,
  onDelete,
}: UseNotebookListOptions) {
  const navigate = useNavigate()
  const searchRef = useRef<HTMLInputElement>(null)
  const [s, dispatch] = useReducer(reducer, INITIAL)
  const [shown, setShown] = useState(false)

  // Tipear agenda la búsqueda; Enter la dispara sin esperar (flush).
  const search = useDebouncedCallback(() => dispatch({ type: "search" }), SEARCH_DEBOUNCE)
  function setQ(v: string) {
    dispatch({ type: "q", q: v })
    search()
  }

  // Escape limpia (y busca por debounce) y desenfoca.
  function onSearchKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") return search.flush()
    if (e.key !== "Escape") return
    if (s.q) setQ("")
    searchRef.current?.blur()
  }

  const pageSize = isMobile ? PAGE_SIZE_MOBILE : PAGE_SIZE
  const { data, isLoading } = useNotebooksPage(
    {
      q: s.debouncedQ,
      status: s.status,
      sort: s.sort,
      reverse: s.reverse,
      page: s.page,
    },
    pageSize,
  )
  const rows = data?.rows ?? []
  const total = data?.total ?? 0
  const pages = Math.max(Math.ceil(total / pageSize), 1)
  // Distingue "todavía no creaste ningún notebook" de "los filtros no matchean nada".
  const filtering = !!s.debouncedQ || s.status !== "todos"
  // Filas de la última carga sin filtrar, para dimensionar el skeleton (sample.ts).
  useSaveSample(!!data && !filtering, { notebooks: Math.min(data?.total ?? 0, pageSize) })

  const goToPage = useCallback((page: number) => dispatch({ type: "page", page }), [])

  // Borrar el último notebook de la última página la deja vacía: retroceder en vez de mostrar nada.
  useEffect(() => {
    if (!isLoading && s.page > pages) goToPage(pages)
  }, [isLoading, s.page, pages, goToPage])

  // Con el editor inline abierto las teclas de fila son suyas (E/Delete sobre otra fila, no).
  const navEnabled = hotkeys && !formOpen
  // Perder las teclas (en Repaso: la cola pasó a verse más) vuelve a ocultar el cursor.
  // setState en render, no effect: se corrige antes de pintar, sin un frame con el outline.
  if (!navEnabled && shown) setShown(false)

  // Si la lista se achica (p. ej. al borrar la última fila seleccionada), el cursor permanece
  // dentro de rango en vez de desaparecer o apuntar fuera de página.
  const clampedSelected = rows.length === 0 ? 0 : Math.min(s.selected, rows.length - 1)
  const current = shown ? rows[clampedSelected] : undefined

  useSafeHotkeys("n", onNew, { preventDefault: true })
  // "slash", no "/": la lib matchea por e.code (ver comentario de mod+slash en app.tsx).
  useSafeHotkeys("slash", () => searchRef.current?.focus(), {
    preventDefault: true,
    enabled: hotkeys,
  })

  // Nav por teclado sobre la página actual: J/K (+ Left/Right) mueven la selección, Enter abre,
  // E edita, Delete/Backspace borra. Pasarse del borde salta de página. El cursor arranca oculto:
  // la primera flecha sólo lo muestra (sin moverlo) y hasta entonces Enter/E/Delete no actúan.
  useSafeHotkeys(
    "j,left",
    () => {
      if (!shown) return setShown(true)
      if (clampedSelected === 0 && s.page > 1) return goToPage(s.page - 1)
      dispatch({ type: "select", index: Math.max(clampedSelected - 1, 0) })
    },
    { preventDefault: true, enabled: navEnabled },
    [shown, clampedSelected, s.page, goToPage, rows.length],
  )
  useSafeHotkeys(
    "k,right",
    () => {
      if (!shown) return setShown(true)
      if (clampedSelected === rows.length - 1 && s.page < pages) return goToPage(s.page + 1)
      dispatch({
        type: "select",
        index: Math.min(clampedSelected + 1, Math.max(rows.length - 1, 0)),
      })
    },
    { preventDefault: true, enabled: navEnabled },
    [shown, clampedSelected, rows.length, s.page, pages, goToPage],
  )
  useSafeHotkeys(
    "enter",
    () => current && navigate(`/notebook/${current.id}`),
    { preventDefault: true, enabled: navEnabled },
    [current, navigate],
  )
  useSafeHotkeys(
    "e",
    () => current && onEdit(current),
    { preventDefault: true, enabled: navEnabled },
    [current, onEdit],
  )
  useSafeHotkeys(
    "backspace,delete",
    () => current && onDelete(current),
    { preventDefault: true, enabled: navEnabled },
    [current, onDelete],
  )

  return {
    q: s.q,
    setQ,
    searchRef,
    onSearchKey,
    status: s.status,
    changeStatus: (status: State["status"]) => dispatch({ type: "status", status }),
    sort: s.sort,
    changeSort: (sort: Sort) => dispatch({ type: "sort", sort }),
    reverse: s.reverse,
    toggleReverse: () => dispatch({ type: "reverse" }),
    rows,
    total,
    page: Math.min(s.page, pages),
    pages,
    goToPage,
    filtering,
    isLoading,
    selected: navEnabled && shown && rows.length > 0 ? clampedSelected : -1,
    open: (nb: NotebookRow) => navigate(`/notebook/${nb.id}`),
  }
}
