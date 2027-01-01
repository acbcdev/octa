import { useCallback, useEffect, useState } from "react"
import { BookOpen, FileText, Info, LayoutGrid, Maximize2 } from "lucide-react"
import { ItemIcon } from "@/core/components/icon"
import { Logo } from "@/shell/sidebar"
import { Button } from "@/core/ui/button"
import { Card } from "@/core/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/core/ui/dialog"
import { cn } from "@/core/lib/utils"
import type { ComplianceDay } from "@/core/store/derive"
import { NotebookCard } from "@/notebooks/notebook-card"
import { NoteCard } from "@/review/note-card"
import { DailyBars, ReadChip } from "@/review/review-stats"
import { DEMO_NOTEBOOKS, DEMO_NOTES } from "./demo-data"

type StageTab = "home" | "notebooks" | "nota"

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(target.closest("input, textarea, select, button, a, [contenteditable='true']"))
}

export function HeroStage({ complianceDays }: { complianceDays: ComplianceDay[] }) {
  const [tab, setTab] = useState<StageTab>("home")
  const [noteIdx, setNoteIdx] = useState(0)
  const [noteOpen, setNoteOpen] = useState(false)

  const current = DEMO_NOTES[noteIdx]
  const currentNotebook = DEMO_NOTEBOOKS.find((nb) => nb.id === current.note.notebook_id)

  const goNext = useCallback(() => {
    setNoteOpen(false)
    setNoteIdx((i) => (i + 1) % DEMO_NOTES.length)
  }, [])

  const goPrev = useCallback(() => {
    setNoteOpen(false)
    setNoteIdx((i) => (i - 1 + DEMO_NOTES.length) % DEMO_NOTES.length)
  }, [])

  const openExpanded = useCallback(() => {
    setNoteOpen(false)
    setTab("nota")
  }, [])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || tab !== "home") return

      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault()
        openExpanded()
        return
      }

      if (e.metaKey || e.ctrlKey || e.altKey || noteOpen) return
      if (isInteractiveTarget(e.target)) return

      if (e.key === "ArrowRight") {
        e.preventDefault()
        goNext()
      } else if (e.key === "ArrowLeft") {
        e.preventDefault()
        goPrev()
      } else if (e.key === "Enter") {
        e.preventDefault()
        setNoteOpen(true)
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [tab, noteOpen, goNext, goPrev, openExpanded])

  const navItems: { id: StageTab; label: string; icon: typeof LayoutGrid }[] = [
    { id: "home", label: "Home", icon: LayoutGrid },
    { id: "notebooks", label: "Notebooks", icon: BookOpen },
    { id: "nota", label: "Nota", icon: FileText },
  ]

  return (
    <div className="mt-10 overflow-hidden rounded-2xl bg-sunken ring-1 ring-border shadow-card dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]">
      <div className="grid grid-cols-1 md:grid-cols-[200px_1fr]">
        <aside className="hidden flex-col justify-between border-r border-sidebar-border bg-sidebar p-4 md:flex">
          <div className="space-y-4">
            <div className="flex items-center gap-2 px-2 py-1 text-sm font-semibold">
              <Logo className="size-5" />
              Octa
            </div>
            <nav aria-label="Vista previa de la app" className="space-y-1 text-xs">
              {navItems.map(({ id, label, icon: Icon }) => {
                const active = tab === id
                return (
                  <button
                    key={id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => {
                      setTab(id)
                      setNoteOpen(false)
                    }}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-2 rounded-pill px-3 py-1.5 text-left transition-colors",
                      active
                        ? "bg-sidebar-accent font-medium text-foreground"
                        : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground",
                    )}
                  >
                    <Icon className="size-3.5" />
                    {label}
                  </button>
                )
              })}
            </nav>
          </div>
          <span className="px-2 font-mono text-2xs text-muted-foreground">Modo local</span>
        </aside>

        {/* Altura mínima fija en desktop para que cambiar entre Home, Notebooks y Nota nunca produzca layout shift. */}
        <div className="flex min-h-[360px] flex-col p-5 sm:p-7 md:min-h-[510px]">
          {tab === "home" && (
            <>
              <div className="mb-4 flex items-end justify-between gap-3">
                <span className="text-xl font-semibold tracking-tight">Repaso</span>
                <DailyBars days={complianceDays} />
              </div>

              <Card className="relative rounded-2xl bg-hero py-5 shadow-hero dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.07)]">
                <div className="w-full px-5 sm:px-8">
                  <NoteCard
                    headingAs="h2"
                    note={current.note}
                    notebook={currentNotebook}
                    position={`${noteIdx + 1}/${DEMO_NOTES.length}`}
                    stats={<ReadChip streak={12} readToday={2} goal={3} />}
                    onOpen={() => setNoteOpen(true)}
                    onOpenExpanded={openExpanded}
                    onPrev={goPrev}
                    onNext={goNext}
                    isFirst={false}
                  />
                </div>
              </Card>
            </>
          )}

          {tab === "notebooks" && (
            <div className="fade-in">
              <div className="mb-4 flex items-baseline justify-between gap-3">
                <span className="text-xl font-semibold tracking-tight">Notebooks</span>
                <span className="mono-dim">{DEMO_NOTEBOOKS.length} notebooks</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {DEMO_NOTEBOOKS.map((nb, i) => (
                  <NotebookCard
                    key={nb.id}
                    notebook={nb}
                    active={noteIdx === i}
                    onOpen={() => {
                      setNoteIdx(i)
                      setTab("nota")
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {tab === "nota" && (
            <Card className="fade-in flex-1 rounded-2xl bg-hero p-6 shadow-hero sm:px-9 sm:py-8 dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.07)]">
              <p className="eyebrow flex items-center gap-1.5">
                <ItemIcon icon={currentNotebook?.icon ?? null} />
                <span className="truncate">{currentNotebook?.name}</span>
              </p>
              <h2 className="mt-2 text-2xl font-normal tracking-tight text-foreground dark:font-light">
                {current.note.title}
              </h2>
              <p className="mt-1 max-w-[65ch] text-sm leading-relaxed text-fg-secondary">
                {current.excerpt}
              </p>
              <p className="max-w-[65ch] text-sm leading-relaxed text-muted-foreground">
                {current.body}
              </p>
              <div className="mt-2 flex items-center gap-3 rounded-xl bg-card px-4 py-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-track">
                  <Info className="size-3.5" />
                </span>
                <span className="text-xs text-fg-secondary">{current.callout}</span>
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Preview modal on-demand (como NoteDialog en Repaso): abrir no mueve el layout debajo. */}
      <Dialog open={noteOpen} onOpenChange={setNoteOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <p className="eyebrow flex items-center gap-1.5">
              <ItemIcon icon={currentNotebook?.icon ?? null} />
              <span className="truncate">{currentNotebook?.name}</span>
            </p>
            <DialogTitle className="mt-1 text-xl font-normal tracking-tight">
              {current.note.title}
            </DialogTitle>
            <DialogDescription className="sr-only">Vista previa de la nota</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm leading-relaxed">
            <p className="text-fg-secondary">{current.excerpt}</p>
            <p className="text-muted-foreground">{current.body}</p>
            <div className="flex items-center gap-3 rounded-xl bg-muted px-4 py-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-track">
                <Info className="size-3.5" />
              </span>
              <span className="text-xs text-fg-secondary">{current.callout}</span>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={openExpanded}>
              <Maximize2 data-icon="inline-start" />
              Vista expandida
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
