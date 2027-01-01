import { useEffect, useLayoutEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { Link, useNavigate, useParams } from "react-router-dom"
import { ChevronDown, ListTree, Bot, PanelRight, PanelRightClose, Plus } from "lucide-react"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { NoteIndex } from "@/notebooks/note-index"
import { NotebookHeader } from "@/notebooks/notebook-header"
import { NotebookSkeleton } from "@/shell/skeletons"
import { Button } from "@/core/ui/button"
import {
  DRAWER_TALL,
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/core/ui/drawer"
import { Kbd } from "@/core/ui/kbd"
import { Sidebar, SidebarProvider } from "@/core/ui/sidebar"
import { Tabs, TabsList, TabsTrigger } from "@/core/ui/tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import { useAgentUi } from "@/agent/agent-ui-context"
import { LazyAgentPanel, useSidebarWidth } from "@/agent/agent-sidebar"
import { useLocalStorage, type Codec } from "@/core/hooks/use-stored"
import { useNotebooks, useDeleteNotebook } from "@/notebooks/notebooks.api"
import { usePinnedNotebookIds } from "@/notebooks/pinned-notebooks"
import { NoteEditor } from "@/notes/note"
import { useCreateNote, useGhostNote, useNotes, useRenameNote } from "@/notes/notes.api"
import { useIsBelow, useIsMobile } from "@/core/hooks/use-mobile"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { useSnapshot } from "@/core/lib/snapshot"
import { EMPTY_READ_STATS, lastEditedNote, readStats } from "@/core/store/derive"
import { alt, mod } from "@/core/lib/utils"

// "bita-nb-index": abierto salvo que valga "0".
const indexCodec: Codec<boolean> = {
  parse: (raw) => raw !== "0",
  serialize: (v) => (v ? "1" : "0"),
}

export function Notebook({ focus, onToggleFocus }: { focus: boolean; onToggleFocus: () => void }) {
  const { id, noteId } = useParams()
  const navigate = useNavigate()
  const { data: notebooks = [] } = useNotebooks()
  const { data: notes = [], isLoading } = useNotes(id!)
  const { data: stats = EMPTY_READ_STATS } = useSnapshot((s) => readStats(s))
  const createNote = useCreateNote()
  const renameNote = useRenameNote()
  const isMobile = useIsMobile()
  const deleteNotebook = useDeleteNotebook()
  const pinned = usePinnedNotebookIds().includes(id!)
  // Mobile ("Hoja", prototype notebook-mobile): la nota ocupa la pantalla y el índice es un bottom
  // sheet que se abre desde la pastilla "3 / 15" de la MobileBar (por portal al slot de la barra).
  const [indexSheet, setIndexSheet] = useState(false)
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null)
  // Layout effect: el slot lo monta el shell en el mismo commit que este notebook, así que no
  // existe aún durante el render; antes del paint ya está y no hay frame sin barra.
  useLayoutEffect(() => {
    setBarSlot(isMobile ? document.getElementById("mobile-bar-slot") : null)
  }, [isMobile])
  // Modales del notebook (editar / borrar): exclusivos.
  const [dialog, setDialog] = useState<"delete" | null>(null)
  // Filtro del índice: vive en el seam de workspace para que alt+J/K recorra sólo las notas
  // visibles sin un ref mutado desde un efecto hijo.
  const [query, setQuery] = useState("")
  const visibleNotes = useMemo(
    () =>
      query
        ? notes.filter((n) =>
            (n.title || "(sin título)").toLowerCase().includes(query.toLowerCase()),
          )
        : notes,
    [notes, query],
  )
  // Nota recién creada desde este pane: su título monta con foco (ver `ghostType`, Nueva nota).
  const [created, setCreated] = useState<string | null>(null)
  const ghostType = useGhostNote(id!, (newNoteId) => {
    setCreated(newNoteId)
    navigate(`/notebook/${id}/${newNoteId}`)
  })
  // Índice = segundo Sidebar (derecha), ⌘⌥B lo colapsa (el provider con `alt`). Solo desktop —
  // en mobile va apilado arriba de la nota (collapsible="none") y no estorba.
  const [savedOpen, setSavedOpen] = useLocalStorage("bita-nb-index", indexCodec)
  // Below lg two sidebars leave the note too narrow: the index starts closed there, and opening it
  // does not change the desktop preference.
  const narrow = useIsBelow(1024)
  const [narrowOpen, setNarrowOpen] = useState(false)
  const indexOpen = narrow ? narrowOpen : savedOpen
  const setIndexOpen = narrow ? setNarrowOpen : setSavedOpen

  // ⌘. con el índice colapsado: abrir el Agente también despliega el sidebar.
  const agent = useAgentUi()
  useEffect(() => {
    if (agent.open) setIndexOpen(true)
  }, [agent.open, setIndexOpen])

  const notebook = notebooks.find((c) => c.id === id)
  // Selección inicial = la última editada. El índice NO se
  // reordena — la lista queda por `position`; sólo cambia la nota en la que caés al entrar.
  // Con noteId válido, nada cambia.
  const selected = notes.find((n) => n.id === noteId) ?? lastEditedNote(notes)

  function rename(n: { id: string; title: string }, value: string) {
    const title = value.trim()
    if (!title || title === n.title) return
    renameNote.mutate({ id: n.id, title })
  }

  function select(target: { id: string }) {
    navigate(`/notebook/${id}/${target.id}`)
    // Mobile: cierra el sheet y la nota nueva arranca desde arriba (scrollea `main`, no el pane).
    if (isMobile) {
      setIndexSheet(false)
      document.getElementById("note-pane")?.closest("main")?.scrollTo({ top: 0 })
    }
  }

  // Auto-corrige la URL: sin noteId, o uno que no matchea ninguna nota del notebook -> la 1ra.
  useEffect(() => {
    if (!isLoading && selected && selected.id !== noteId) {
      navigate(`/notebook/${id}/${selected.id}`, { replace: true })
    }
  }, [id, noteId, selected, isLoading, navigate])

  // Nav del índice entre notas en alt+J/K (ADR 0024): ⌘K es la palette y ⌘←/→ es inicio/fin de
  // línea en el editor. Forzado con enableOnContentEditable para andar con el foco en el editor.
  // Se mueven sobre las notas VISIBLES (el filtro de búsqueda): saltar a una fila escondida
  // se sentiría como un bug. Nueva nota no tiene tecla: ⌘N es del browser (ADR 0024).
  function step(dir: "back" | "forward") {
    const ids = visibleNotes.map((n) => n.id)
    const i = ids.indexOf(selected?.id ?? "")
    const target = ids[dir === "forward" ? Math.min(i + 1, ids.length - 1) : Math.max(i - 1, 0)]
    if (target) select({ id: target })
  }
  useSafeHotkeys(
    "alt+j",
    () => step("back"),
    { enableOnContentEditable: true, preventDefault: true },
    [visibleNotes, selected],
  )
  useSafeHotkeys(
    "alt+k",
    () => step("forward"),
    { enableOnContentEditable: true, preventDefault: true },
    [visibleNotes, selected],
  )

  function create() {
    createNote.mutate(id!, {
      onSuccess: (note) => {
        setCreated(note.id)
        setIndexSheet(false)
        setNarrowOpen(false)
        navigate(`/notebook/${id}/${note.id}`)
      },
    })
  }

  const read = notes.filter((n) => (stats?.byNote.get(n.id)?.count ?? 0) > 0).length
  const pct = readPercent(read, notes.length)

  // Loading ANTES que "no encontrado": notebooks y notas salen del mismo snapshot, así que mientras
  // carga `notebook` es undefined y sin este orden flasheaba el "no existe".
  // Default por pantalla (si el usuario nunca lo arrastró): más ancho en monitores grandes, donde
  // 272px se veía chico para el índice y sobre todo para el chat.
  const { width, dragging, resizeHandle } = useSidebarWidth(
    "notebook-sidebar-width",
    innerWidth >= 1536 ? 400 : innerWidth >= 1280 ? 336 : 272,
  )
  if (isLoading) return <NotebookSkeleton />
  if (!notebook) return <MissingNotebook />

  // Índice del notebook: header + búsqueda + notas + Nueva nota. Desktop: segundo Sidebar (derecha).
  // Mobile: adentro del bottom sheet. Mismo contenido, otro contenedor. Variant E ("UI Octa"):
  // header compacto + chips, búsqueda con /, filas con frescura y
  // footer con Nueva nota. Solo la lista scrollea — cabecera y acciones quedan fijas.
  const index = (
    <>
      <NotebookHeader
        notebook={notebook}
        pinned={pinned}
        read={read}
        total={notes.length}
        pct={pct}
        onDelete={() => setDialog("delete")}
      />

      <NoteIndex
        notebookId={id!}
        notes={notes}
        visibleNotes={visibleNotes}
        query={query}
        onQueryChange={setQuery}
        stats={stats}
        selectedId={selected?.id}
        onSelect={(target) => {
          // Picking another note hands the space back to it.
          if (target.id !== selected?.id) setNarrowOpen(false)
          select(target)
        }}
        onRename={rename}
      />

      <div className="shrink-0 border-t p-3">
        <Button className="w-full max-md:h-11" onClick={create}>
          <Plus />
          Nueva nota
        </Button>
      </div>
    </>
  )

  return (
    // Mobile: una columna — índice del notebook arriba, nota abajo (a 393px la nota partida en dos
    // columnas queda de ~120px y el título rompe letra por letra). Scrollea `main`, no cada panel.
    <SidebarProvider
      alt
      open={indexOpen}
      onOpenChange={setIndexOpen}
      className={`fade-in flex-col md:h-full md:min-h-0 md:flex-row${dragging ? " **:transition-none!" : ""}`}
      style={{ "--sidebar-width": `${width}px` } as React.CSSProperties}
    >
      {!focus && !isMobile && (
        <PanelControls
          open={indexOpen}
          // The Agent stays one click away while the panel is closed below lg.
          showAgent={indexOpen || (narrow && !agent.open)}
          onToggleOpen={() => setIndexOpen((o) => !o)}
          agent={agent.open}
          onToggleAgent={agent.toggle}
        />
      )}
      <div id="note-pane" className="min-w-0 flex-1 md:overflow-y-auto">
        {selected ? (
          <NoteEditor
            key={selected.id}
            id={selected.id}
            focus={focus}
            onToggleFocus={onToggleFocus}
            embedded
            autoFocusTitle={selected.id === created}
          />
        ) : (
          // Sin pantalla de vacío: es la primera nota sin escribir. Tipear la crea.
          <div className="mx-auto max-w-read px-4 pt-9 sm:px-8 md:max-w-note lg:px-20">
            <div className="mb-8 flex h-8 items-center">
              <span className="mono-dim">nota nueva · todavía no existe</span>
            </div>
            <textarea
              autoFocus
              rows={1}
              aria-label="Título de la primera nota"
              placeholder="Título"
              onChange={(e) => ghostType(e.target.value)}
              className="field-sizing-content w-full resize-none bg-transparent text-4xl font-semibold tracking-tighter outline-none placeholder:text-muted-foreground"
            />
            <p className="mt-6 text-base text-muted-foreground">
              Escribí para crear la primera nota de este notebook.
            </p>
          </div>
        )}
      </div>

      {!focus && !isMobile && (
        <Sidebar side="right" collapsible="offcanvas">
          {resizeHandle}
          {agent.open ? <LazyAgentPanel /> : index}
        </Sidebar>
      )}

      {isMobile && (
        <MobileNotebookIndex
          focus={focus}
          barSlot={barSlot}
          indexOpen={indexSheet}
          setIndexOpen={setIndexSheet}
          position={selected ? notes.indexOf(selected) + 1 : null}
          total={notes.length}
        >
          {index}
        </MobileNotebookIndex>
      )}

      {/* Borrar deja la pantalla sin notebook que mostrar, así que vuelve a la lista. */}
      <ConfirmDelete
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
        what={notebook.name}
        onConfirm={() => deleteNotebook.mutate(notebook.id, { onSuccess: () => navigate("/") })}
      />
    </SidebarProvider>
  )
}

function readPercent(read: number, total: number) {
  return total ? Math.round((read / total) * 100) : 0
}

// Grupo fijo en la esquina superior derecha (mismo lugar que el Sidebar `fixed` que controla):
// toggle Notas ⇄ Agente + trigger del sidebar.
function PanelControls({
  open,
  showAgent,
  onToggleOpen,
  agent,
  onToggleAgent,
}: {
  open: boolean
  showAgent: boolean
  onToggleOpen: () => void
  agent: boolean
  onToggleAgent: () => void
}) {
  const Dest = agent ? ListTree : Bot
  const btn =
    "grid size-7 shrink-0 cursor-pointer place-items-center rounded-pill text-muted-foreground transition-[color,background-color,scale] duration-150 ease-out hover:bg-muted hover:text-foreground active:scale-95"
  return (
    <div className="fixed top-0 right-3 z-20 flex h-12 items-center">
      {showAgent && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={onToggleAgent}
              aria-label={agent ? "Ir a Notas" : "Ir a Agente"}
              className={btn}
            >
              <Dest className="size-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent>
            {agent ? "Notas" : "Agente"} {!agent && <Kbd>⌘.</Kbd>}
          </TooltipContent>
        </Tooltip>
      )}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={onToggleOpen}
            aria-label={open ? "Ocultar panel" : "Mostrar panel"}
            className={btn}
          >
            {open ? <PanelRightClose className="size-5" /> : <PanelRight className="size-5" />}
          </button>
        </TooltipTrigger>
        <TooltipContent>
          {open ? "Ocultar panel" : "Mostrar panel"} · {mod(alt("B"))}
        </TooltipContent>
      </Tooltip>
    </div>
  )
}

function MissingNotebook() {
  return (
    <div className="mx-auto max-w-read px-4 pt-9 sm:px-8 md:max-w-note lg:px-20">
      <div className="mb-8 flex h-8 items-center">
        <Link to="/" className="mono-dim hover:text-foreground">
          ← notebooks
        </Link>
      </div>
      <h1 className="text-4xl font-semibold tracking-tighter text-muted-foreground">
        Este notebook no existe.
      </h1>
    </div>
  )
}

function MobileNotebookIndex({
  focus,
  barSlot,
  indexOpen,
  setIndexOpen,
  position,
  total,
  children,
}: {
  focus: boolean
  barSlot: HTMLElement | null
  indexOpen: boolean
  setIndexOpen: (open: boolean) => void
  position: number | null
  total: number
  children: React.ReactNode
}) {
  const agent = useAgentUi()
  return (
    <>
      {/* Un solo Drawer: la pastilla abre en Notas, el ícono en Agente. */}
      <Drawer
        open={indexOpen || agent.open}
        onOpenChange={(o) => {
          if (o) return
          setIndexOpen(false)
          agent.close()
        }}
      >
        <DrawerContent className={DRAWER_TALL}>
          <DrawerTitle className="sr-only">Notas y Agente</DrawerTitle>
          <DrawerDescription className="sr-only">
            Elegí una nota para abrirla o hablá con el Agente
          </DrawerDescription>
          <Tabs
            value={agent.open ? "agent" : "notes"}
            onValueChange={(v) => {
              agent.setOpen(v === "agent")
              setIndexOpen(v !== "agent")
            }}
            className="shrink-0 px-4 pt-3"
          >
            <TabsList className="w-full">
              <TabsTrigger value="notes">Notas</TabsTrigger>
              <TabsTrigger value="agent">Agente</TabsTrigger>
            </TabsList>
          </Tabs>
          {agent.open ? <LazyAgentPanel /> : children}
        </DrawerContent>
      </Drawer>
      {!focus &&
        barSlot &&
        createPortal(
          <>
            <button
              onClick={() => agent.setOpen(true)}
              aria-label="Agente"
              className="ml-auto grid size-11 shrink-0 cursor-pointer place-items-center rounded-pill text-muted-foreground transition-[color,scale] duration-150 ease-out hover:text-foreground active:scale-95"
            >
              <Bot className="size-5" />
            </button>
            <button
              onClick={() => {
                agent.close()
                setIndexOpen(true)
              }}
              aria-label="Ver todas las notas"
              className="mr-1 flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-pill bg-muted px-4 text-base whitespace-nowrap transition-[background-color,scale] duration-150 ease-out active:scale-[0.98]"
            >
              <ListTree className="size-4 shrink-0 text-muted-foreground" />
              <span className="tabular-nums">{position ? `${position} / ${total}` : "Notas"}</span>
              <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </>,
          barSlot,
        )}
    </>
  )
}
