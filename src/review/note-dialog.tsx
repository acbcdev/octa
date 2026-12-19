import { useEffect, useRef, useState, type ReactElement } from "react"
import { useHotkeys } from "react-hotkeys-hook"
import { Maximize2 } from "lucide-react"
import { useNoteDraft } from "@/notes/notes.api"
import { NoteBody } from "@/notes/note-body"
import { NoteActions } from "@/notes/note-actions"
import { Button } from "@/core/ui/button"
import { AgentDialogCard } from "@/agent/agent-dialog-card"
import { useAgentUi } from "@/agent/agent-ui"
import { Drialog, DrialogContent, DrialogTitle } from "@/core/ui/drialog"
import { Kbd } from "@/core/ui/kbd"
import { ItemIcon } from "@/core/components/icon"
import type { Notebook, Note } from "@/core/types/database"

// El textarea del título ES el DrialogTitle: mantiene el título accesible de Radix.
const wrapTitle = (el: ReactElement) => <DrialogTitle asChild>{el}</DrialogTitle>

// La nota de Repaso en grande, estilo "página" (Notion-like): todo en flujo normal dentro de una
// columna centrada, sin header/footer fijos — solo el expand flota arriba a la izquierda.
// Vive fuera de Review porque el gate de Enter es suyo: mientras está abierto, Enter lo maneja
// este componente (Review desactiva el suyo con `enabled: !dialogOpen`).
export function NoteDialog({
  note,
  notebook,
  open,
  marked,
  reads,
  onOpenChange,
  onMarkRead,
  onExpand,
  onDeleted,
}: {
  note: Note
  notebook: Notebook | undefined
  open: boolean
  marked: boolean
  reads: number
  onOpenChange: (open: boolean) => void
  onMarkRead: () => void
  onExpand: () => void
  onDeleted: () => void
}) {
  // Callback ref, no useRef: Radix monta el contenido un tick después de que `open` pasa a true
  // (patrón Presence) — un efecto atado a [open] solo no vería el nodo real todavía. Con state,
  // el effect de abajo se re-dispara en cuanto el botón se monta.
  const [markReadBtn, setMarkReadBtn] = useState<HTMLButtonElement | null>(null)
  const [readyToMark, setReadyToMark] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)

  // "Preguntar a la IA" desde el editor: el modal deja inerte el sidebar del Agente, así que el
  // panel (mismo hilo) se cuelga acá dentro mientras el dialog está abierto.
  const { setDialogHost, setDialogNote, dialogHost, dialogUi, setDialogUi } = useAgentUi()
  useEffect(() => {
    if (!open) return
    setDialogHost(true)
    return () => setDialogHost(false)
  }, [open, setDialogHost])

  // La nota abierta es el chip de contexto del Agente (como en la pantalla Nota).
  useEffect(() => {
    if (!open) return
    setDialogNote({ id: note.id, title: note.title })
    return () => setDialogNote(null)
  }, [open, note.id, note.title, setDialogNote])

  // Autosave, título y doc en vivo: el mismo borrador que la pantalla Nota (ADR 0021). `open`
  // hace que el hook guarde al cerrar, también en cierres programáticos (borrar, expandir).
  const draft = useNoteDraft(note.id, open)

  // Guardar ANTES de avanzar (ADR 0020): el id cambia y el hook también guardaría, pero explícito.
  function markRead() {
    draft.flush()
    onMarkRead()
  }

  // Gate de "Enter marca leído": recién se arma cuando el botón "Marcar leído" (al final del
  // contenido) es visible — evita marcar leído sin haber llegado a leerlo.
  useEffect(() => {
    setReadyToMark(false)
    if (!open || !markReadBtn) return
    const observer = new IntersectionObserver(([entry]) => setReadyToMark(entry.isIntersecting))
    observer.observe(markReadBtn)
    return () => observer.disconnect()
  }, [open, markReadBtn])

  // `!confirming`: con el ConfirmDelete arriba, Enter es del botón enfocado (Cancelar) — si no,
  // marcaría leído una nota que estás por borrar y mete basura en read_log.
  useHotkeys(
    "enter",
    markRead,
    { preventDefault: true, enabled: open && readyToMark && !marked && !confirming },
    [markRead, open, readyToMark, marked, confirming],
  )

  // mod+enter expande la nota (misma acción que el botón Maximize2). Vive acá — no en Review —
  // porque Review usa useSafeHotkeys y se bloquea solo cuando este dialog está abierto.
  useHotkeys("mod+enter", onExpand, { preventDefault: true, enabled: open && !confirming }, [
    onExpand,
    open,
    confirming,
  ])

  return (
    <Drialog open={open} onOpenChange={onOpenChange}>
      <DrialogContent
        showCloseButton={false}
        // Esc con la card del Agente abierta la minimiza; el dialog se cierra con el siguiente Esc.
        onEscapeKeyDown={(e) => {
          if (dialogHost && !dialogUi.min) {
            e.preventDefault()
            setDialogUi({ min: true })
          }
        }}
        // Foco al contenedor scrolleable (no al primer botón) → ↑/↓, PageUp/Down y Space
        // scrollean el dialog con el comportamiento nativo del browser, sin handlers.
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          scroller.current?.focus()
        }}
        className="flex gap-0 overflow-hidden p-0 md:h-[85vh] md:max-w-5xl"
      >
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Sin X: cerrar es Esc o click afuera (deslizar el asa en mobile). Expand a la
            izquierda, acciones a la derecha.
            Barra en flujo (no absolute) para que el scrollbar del contenido arranque debajo y no
            pase por encima de los botones. */}
          <div className="flex shrink-0 items-center justify-between p-2">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Abrir nota en foco"
              onClick={onExpand}
            >
              <Maximize2 className="size-3.5" />
            </Button>
            <NoteActions
              note={{ ...note, title: draft.title }}
              content={draft.getDoc}
              confirming={confirming}
              onConfirmingChange={setConfirming}
              onDeleted={onDeleted}
            />
          </div>

          <div
            ref={scroller}
            tabIndex={-1}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-8 focus:outline-none sm:px-12 sm:pt-6 sm:pb-10"
          >
            <div className="mx-auto flex min-h-full max-w-2xl flex-col">
              <p className="eyebrow mb-4 flex items-center gap-1.5">
                <ItemIcon icon={notebook?.icon ?? null} />
                {notebook?.name ?? "Sin notebook"}
                {/* Cuántas veces se leyó esta nota (filas en read_log): contexto de "¿ya la vi?" */}
                <span className="mono-dim normal-case">
                  · {reads === 0 ? "sin repasos" : `${reads} ${reads === 1 ? "repaso" : "repasos"}`}
                </span>
              </p>
              <NoteBody
                draft={draft}
                titleWrap={wrapTitle}
                titleSize="text-5xl! leading-tight! font-semibold!"
              />
              <div className="mt-10 flex items-center justify-end gap-4 border-t pt-6 md:justify-between">
                <span className="hidden text-xs text-muted-foreground md:block">
                  {marked ? (
                    <>
                      Listo — <Kbd>→</Kbd> para la siguiente
                    </>
                  ) : (
                    <>
                      <Kbd>Enter</Kbd> marcar leído y pasar a la siguiente
                    </>
                  )}
                </span>
                {/* ref: gate de Enter — el hotkey se arma cuando este botón es visible */}
                <Button ref={setMarkReadBtn} size="lg" block disabled={marked} onClick={markRead}>
                  {marked ? "Leído" : "Leído y siguiente"}
                </Button>
              </div>
            </div>
          </div>
        </div>
        <AgentDialogCard />
      </DrialogContent>
    </Drialog>
  )
}
