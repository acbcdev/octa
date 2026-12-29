import { useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { ArrowRight, HardDrive, Info } from "lucide-react"
import { ItemIcon } from "@/core/components/icon"
import { Logo } from "@/shell/sidebar"
import { Button } from "@/core/ui/button"
import { Kbd } from "@/core/ui/kbd"
import { TooltipProvider } from "@/core/ui/tooltip"
import { cn } from "@/core/lib/utils"
import { LOCAL_STORE_PREFIX } from "@/core/store/local-store"
import { setStorageMode } from "@/core/store/mode"
import { HabitOverlayContext } from "@/habits/habit-overlay-context"
import { habitTileState } from "@/habits/habit-tile-state"
import { HabitTile } from "@/habits/habit-tiles"
import { formatClock } from "@/habits/habit-timer"
import { HabitZoomDialog } from "@/habits/habit-zoom"
import { NotebookCard } from "@/notebooks/notebook-card"
import { DailyBars } from "@/review/review-stats"
import {
  DEMO_NOTEBOOKS,
  DEMO_NOTES,
  INITIAL_HABITS,
  SHORTCUTS,
  demoComplianceDays,
  toHabitState,
  type DemoHabitItem,
} from "./demo-data"
import { HeroStage } from "./hero-stage"

function countLocalNotes(): number {
  try {
    const raw = localStorage.getItem(`${LOCAL_STORE_PREFIX}notes`)
    if (!raw) return 0
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return 0
    return parsed.filter(
      (n) => typeof n === "object" && n !== null && !(n as { deleted_at?: unknown }).deleted_at,
    ).length
  } catch {
    return 0
  }
}

function HeroActions({ localNotes, size = "xl" }: { localNotes: number; size?: "lg" | "xl" }) {
  if (localNotes > 0) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Button size={size} onClick={() => setStorageMode("local")}>
          Seguir sin cuenta
          <ArrowRight data-icon="inline-end" />
        </Button>
        <Button variant="secondary" size={size} asChild>
          <Link to="/login">Entrar con email</Link>
        </Button>
        <span className="font-mono text-xs text-muted-foreground">
          {localNotes} {localNotes === 1 ? "nota local" : "notas locales"}
        </span>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button size={size} asChild>
        <Link to="/login">
          Entrar
          <ArrowRight data-icon="inline-end" />
        </Link>
      </Button>
      <Button variant="secondary" size={size} onClick={() => setStorageMode("local")}>
        <HardDrive data-icon="inline-start" />
        Probar sin cuenta
      </Button>
    </div>
  )
}

export function Landing() {
  const [localNotes] = useState(countLocalNotes)
  const [habits, setHabits] = useState<DemoHabitItem[]>(INITIAL_HABITS)
  const [zoomHabitId, setZoomHabitId] = useState<string | null>(null)
  const [activeNb, setActiveNb] = useState(0)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  const hasRunning = habits.some((item) => item.habit.metric === "time" && item.running)

  useEffect(() => {
    if (!hasRunning) return
    const id = window.setInterval(() => {
      setHabits((prev) =>
        prev.map((item) => {
          if (item.habit.metric !== "time" || !item.running) return item
          const next = item.total + 1
          if (item.habit.kind === "good" && next >= item.habit.target) {
            return { ...item, total: item.habit.target, running: false }
          }
          return { ...item, total: next }
        }),
      )
    }, 1000)
    return () => window.clearInterval(id)
  }, [hasRunning])

  const complianceDays = useMemo(() => demoComplianceDays(habits), [habits])
  const activeNotebook = DEMO_NOTEBOOKS[activeNb]
  const activeNote =
    DEMO_NOTES.find((n) => n.note.notebook_id === activeNotebook.id) ?? DEMO_NOTES[0]

  const overlayActions = useMemo(() => ({ openZoom: setZoomHabitId, openHabits: () => {} }), [])
  const zoomedItem = zoomHabitId ? habits.find((item) => item.habit.id === zoomHabitId) : undefined

  function setHabitDay(id: string, dayIndex: number, valueStorage: number) {
    setHabits((prev) =>
      prev.map((item) => {
        if (item.habit.id !== id) return item
        if (dayIndex === item.pastDays.length) {
          return { ...item, total: valueStorage, running: false }
        }
        const pastDays = item.pastDays.map((cell, idx) =>
          idx === dayIndex ? { ...cell, amount: valueStorage } : cell,
        )
        return { ...item, pastDays }
      }),
    )
  }

  function toggleHabit(id: string) {
    setHabits((prev) => {
      const target = prev.find((item) => item.habit.id === id)
      const startingTime = target?.habit.metric === "time" && !target.running
      return prev.map((item) => {
        if (item.habit.id !== id) {
          // Como habit-timer.ts: un solo cronómetro activo a la vez.
          return startingTime && item.habit.metric === "time" && item.running
            ? { ...item, running: false }
            : item
        }
        const h = item.habit
        if (h.metric === "check") return { ...item, total: item.total >= h.target ? 0 : h.target }
        if (h.metric === "count")
          return { ...item, total: item.total >= h.target ? 0 : item.total + 1 }
        if (h.kind === "good" && item.total >= h.target) return { ...item, total: 0, running: true }
        return { ...item, running: !item.running }
      })
    })
  }

  return (
    <TooltipProvider>
      <div id="top" className="fade-in min-h-dvh bg-background text-foreground">
        <header
          className={cn(
            "sticky top-0 z-40 w-full border-b bg-background/80 backdrop-blur-md transition-colors duration-150",
            scrolled ? "border-border/70" : "border-transparent",
          )}
        >
          <div className="mx-auto flex h-16 max-w-[1040px] items-center justify-between gap-4 px-5 sm:px-8">
            <a
              href="#top"
              className="flex items-center gap-2.5 text-foreground focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              <Logo className="size-6" />
              <span className="text-base font-semibold tracking-tight">Octa</span>
            </a>

            <div className="flex items-center gap-2">
              {localNotes > 0 ? (
                <>
                  <Button variant="ghost" size="default" asChild>
                    <Link to="/login">Entrar</Link>
                  </Button>
                  <Button size="default" onClick={() => setStorageMode("local")}>
                    Seguir sin cuenta
                    <ArrowRight data-icon="inline-end" />
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="ghost"
                    size="default"
                    onClick={() => setStorageMode("local")}
                    className="text-muted-foreground max-sm:hidden"
                  >
                    Probar sin cuenta
                  </Button>
                  <Button size="default" asChild>
                    <Link to="/login">Entrar</Link>
                  </Button>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1040px] px-5 sm:px-8">
          {/* Hero amplio + escena interactiva de la app */}
          <section className="pt-14 pb-16 sm:pt-20 sm:pb-20">
            <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
              <div>
                <h1 className="text-3xl font-normal tracking-tighter text-balance text-foreground sm:text-4xl dark:font-light">
                  Escribir es fácil.
                  <br />
                  <span className="text-muted-foreground">Volver a leer, no.</span>
                </h1>
                <p className="mt-4 max-w-[48ch] text-base leading-relaxed text-fg-secondary">
                  Notas, repaso diario y hábitos en una sola superficie rápida, diseñada para vivir
                  en el teclado.
                </p>
              </div>
              <HeroActions localNotes={localNotes} size="xl" />
            </div>

            <HeroStage complianceDays={complianceDays} />
          </section>

          {/* Capítulo 01 — Hábitos */}
          <section id="habitos" className="border-t border-border py-16 sm:py-20">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <span className="font-mono text-xs text-muted-foreground">01 · HÁBITOS</span>
                <h2 className="mt-2 text-2xl font-normal tracking-tight text-foreground">
                  Tus hábitos, en la misma pantalla
                </h2>
              </div>
              <div className="flex items-end gap-3">
                <span className="font-mono text-2xs text-muted-foreground">14 días</span>
                <DailyBars days={complianceDays} />
              </div>
            </div>

            <HabitOverlayContext.Provider value={overlayActions}>
              <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {habits.map((item) => {
                  const state = toHabitState(item)
                  return (
                    <HabitTile
                      key={item.habit.id}
                      e={{ h: item.habit, state }}
                      total={item.total}
                      running={item.running}
                      clock={item.running ? formatClock(item.total) : null}
                      onQuick={() => toggleHabit(item.habit.id)}
                      onWrite={(dayIdx, val) => setHabitDay(item.habit.id, dayIdx, val)}
                    />
                  )
                })}
              </div>
            </HabitOverlayContext.Provider>

            {zoomedItem &&
              (() => {
                const { block, run } = habitTileState(
                  zoomedItem.habit,
                  zoomedItem.total,
                  zoomedItem.running,
                  zoomedItem.running ? formatClock(zoomedItem.total) : null,
                )
                return (
                  <HabitZoomDialog
                    h={zoomedItem.habit}
                    total={zoomedItem.total}
                    r={run}
                    block={block}
                    onQuick={() => toggleHabit(zoomedItem.habit.id)}
                    onClose={() => setZoomHabitId(null)}
                  />
                )
              })()}
          </section>

          {/* Capítulo 02 — Notebooks + Nota */}
          <section id="notebooks" className="border-t border-border py-16 sm:py-20">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <span className="font-mono text-xs text-muted-foreground">
                  02 · NOTEBOOKS Y NOTA
                </span>
                <h2 className="mt-2 text-2xl font-normal tracking-tight text-foreground">
                  Escribí sin distraerte. El progreso se calcula solo.
                </h2>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Kbd>⌘</Kbd>
                <Kbd>K</Kbd>
                <span>saltar a cualquier notebook</span>
              </div>
            </div>

            <div className="mt-8 grid items-stretch gap-4 lg:grid-cols-12">
              <div className="grid gap-3 sm:grid-cols-2 lg:col-span-6">
                {DEMO_NOTEBOOKS.map((nb, i) => (
                  <NotebookCard
                    key={nb.id}
                    notebook={nb}
                    active={activeNb === i}
                    onOpen={() => setActiveNb(i)}
                  />
                ))}
              </div>

              <div className="flex flex-col justify-between rounded-2xl bg-hero p-6 shadow-hero lg:col-span-6 dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.07)]">
                <div key={activeNote.note.id} className="note-in">
                  <p className="eyebrow flex items-center gap-1.5">
                    <ItemIcon icon={activeNotebook.icon} />
                    <span className="truncate">{activeNotebook.name}</span>
                  </p>
                  <h3 className="mt-3 line-clamp-2 min-h-[2lh] text-2xl font-normal tracking-tight text-foreground dark:font-light">
                    {activeNote.note.title}
                  </h3>
                  <p className="mt-3 line-clamp-4 min-h-[4lh] max-w-[58ch] text-sm leading-relaxed text-fg-secondary">
                    {activeNote.excerpt}
                  </p>
                  <div className="mt-5 flex min-h-13 items-center gap-3 rounded-xl bg-card px-4 py-3">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-track">
                      <Info className="size-3.5" />
                    </span>
                    <span className="line-clamp-2 text-xs text-fg-secondary">
                      {activeNote.callout}
                    </span>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-foreground/8 pt-4">
                  {SHORTCUTS.map((s) => (
                    <span
                      key={s.label}
                      className="inline-flex items-center gap-1.5 rounded-pill bg-card px-3 py-1 text-xs text-muted-foreground"
                    >
                      {s.keys.map((k) => (
                        <Kbd key={k}>{k}</Kbd>
                      ))}
                      <span>{s.label}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </main>

        {/* Footer editorial: tarjeta CTA + barra sobria + wordmark monumental */}
        <footer className="border-t border-border bg-sunken pt-14 pb-8">
          <div className="mx-auto max-w-[1040px] px-5 sm:px-8">
            <div className="flex flex-col items-start justify-between gap-6 rounded-2xl bg-hero p-7 shadow-hero sm:flex-row sm:items-center sm:px-10 sm:py-9 dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.07)]">
              <div>
                <h2 className="text-2xl font-normal tracking-tight text-foreground dark:font-light">
                  Empezá hoy, sin fricción.
                </h2>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  Sin contraseñas. Sin cuenta obligatoria.
                </p>
              </div>
              <HeroActions localNotes={localNotes} size="lg" />
            </div>

            <div className="mt-10 flex flex-col justify-between gap-5 border-t border-border pt-7 text-xs text-muted-foreground sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <a
                  href="#top"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-foreground"
                >
                  <Logo className="size-5" />
                  Octa
                </a>
                <span className="inline-flex items-center gap-1.5 font-mono text-2xs">
                  <span className="size-1.5 rounded-dot bg-signal" />
                  Web · Android · Local
                </span>
              </div>

              <nav className="flex flex-wrap items-center gap-6" aria-label="Footer">
                <a href="#top" className="transition-colors hover:text-foreground">
                  Repaso
                </a>
                <a href="#habitos" className="transition-colors hover:text-foreground">
                  Hábitos
                </a>
                <a href="#notebooks" className="transition-colors hover:text-foreground">
                  Notebooks
                </a>
                <span className="font-mono">© 2026</span>
              </nav>
            </div>

            <div
              aria-hidden="true"
              className="mt-8 flex items-end justify-between overflow-hidden border-t border-border/50 pt-6 text-foreground/14 select-none [mask-image:linear-gradient(to_bottom,black_20%,transparent_95%)]"
            >
              <svg viewBox="0 0 320 82" className="h-20 w-auto sm:h-28" fill="currentColor">
                <text
                  x="0"
                  y="70"
                  fontFamily="inherit"
                  fontSize="86"
                  fontWeight="300"
                  letterSpacing="-4"
                >
                  Octa
                </text>
              </svg>
              <Logo className="mb-1 size-16 sm:size-24" />
            </div>
          </div>
        </footer>
      </div>
    </TooltipProvider>
  )
}
