import { useState } from "react"
import { Link } from "react-router-dom"
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  FileText,
  Flame,
  HardDrive,
  Info,
  LayoutGrid,
  Pause,
  Play,
  Plus,
} from "lucide-react"
import { Logo } from "@/shell/sidebar"
import { Button } from "@/core/ui/button"
import { Kbd } from "@/core/ui/kbd"
import { cn } from "@/core/lib/utils"
import { setStorageMode } from "@/core/store/mode"

interface DemoNote {
  id: string
  notebook: string
  title: string
  excerpt: string
}

interface DemoHabit {
  id: string
  name: string
  unit: string
  current: number
  target: number
  kind: "good" | "bad"
  metric: "check" | "count" | "time"
  running?: boolean
}

const DEMO_NOTES: DemoNote[] = [
  {
    id: "n1",
    notebook: "Designing Data-Intensive Applications",
    title: "Por qué el log es la fuente de verdad",
    excerpt:
      "Todo índice secundario, caché o vista materializada es una proyección derivada de un registro append-only. Si podés reconstruir el estado desde el log, el esquema deja de ser una jaula.",
  },
  {
    id: "n2",
    notebook: "A Philosophy of Software Design",
    title: "Módulos profundos vs. capas finas",
    excerpt:
      "Una buena abstracción esconde complejidad detrás de una interfaz chica. Cuando dividir una clase hace que el costo de entenderla suba, la frontera está en el lugar equivocado.",
  },
  {
    id: "n3",
    notebook: "Finanzas personales · notas",
    title: "Margen de seguridad en valuación",
    excerpt:
      "No alcanza con estimar un valor razonable: el margen existe para absorber errores de cálculo y años malos sin perder capital permanente.",
  },
]

const INITIAL_HABITS: DemoHabit[] = [
  {
    id: "h1",
    name: "Leer",
    unit: "min",
    current: 25,
    target: 30,
    kind: "good",
    metric: "time",
    running: true,
  },
  { id: "h2", name: "Entrenar", unit: "", current: 1, target: 1, kind: "good", metric: "check" },
  { id: "h3", name: "Agua", unit: "vasos", current: 5, target: 8, kind: "good", metric: "count" },
  {
    id: "h4",
    name: "Scroll nocturno",
    unit: "min",
    current: 0,
    target: 15,
    kind: "bad",
    metric: "time",
  },
]

const COMPLIANCE_14D: { pct: number; met: boolean; today?: boolean }[] = [
  { pct: 0.72, met: false },
  { pct: 1, met: true },
  { pct: 1, met: true },
  { pct: 0.45, met: false },
  { pct: 1, met: true },
  { pct: 0.85, met: false },
  { pct: 1, met: true },
  { pct: 1, met: true },
  { pct: 1, met: true },
  { pct: 0.6, met: false },
  { pct: 1, met: true },
  { pct: 1, met: true },
  { pct: 1, met: true },
  { pct: 0.78, met: false, today: true },
]

const DEMO_NOTEBOOKS = [
  { id: "nb1", name: "Designing Data-Intensive Applications", status: "active", pct: 76 },
  { id: "nb2", name: "A Philosophy of Software Design", status: "done", pct: 100 },
  { id: "nb3", name: "Sistemas distribuidos · MIT 6.824", status: "paused", pct: 41 },
  { id: "nb4", name: "Finanzas personales · notas", status: "active", pct: 60 },
] as const

const SHORTCUTS = [
  { keys: ["Enter"], label: "Abrir nota en repaso" },
  { keys: ["←", "→"], label: "Recorrer la cola" },
  { keys: ["⌘", "K"], label: "Ir a cualquier notebook" },
  { keys: ["h", "1"], label: "Marcar hábito" },
] as const

function countLocalNotes(): number {
  try {
    const raw = localStorage.getItem("bita-local:notes")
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

function ComplianceBars({ todayMet }: { todayMet: boolean }) {
  return (
    <div className="flex items-end gap-1" aria-label="Cumplimiento últimos 14 días">
      {COMPLIANCE_14D.map((d, i) => {
        const isMet = d.today ? todayMet : d.met
        const height = Math.max(18, Math.round((d.today && todayMet ? 1 : d.pct) * 100))
        return (
          <span
            key={i}
            className="flex h-5 w-1.5 items-end"
            title={d.today ? "Hoy" : `Día ${i + 1}`}
          >
            <span
              style={{ height: `${height}%` }}
              className={cn(
                "w-full rounded-xs transition-[height,background-color] duration-200 ease-out",
                isMet ? "bg-signal" : d.today ? "bg-fg-secondary" : "bg-muted-foreground/45",
              )}
            />
          </span>
        )
      })}
    </div>
  )
}

function HabitDemoTile({ habit, onToggle }: { habit: DemoHabit; onToggle: () => void }) {
  const met = habit.kind === "good" ? habit.current >= habit.target : habit.current <= habit.target
  const pct =
    habit.kind === "good"
      ? Math.min(100, Math.round((habit.current / habit.target) * 100))
      : habit.current === 0
        ? 0
        : Math.min(100, Math.round((habit.current / habit.target) * 100))

  return (
    <button
      type="button"
      onClick={onToggle}
      className="hatch group relative flex h-30 cursor-pointer flex-col justify-between overflow-hidden rounded-xl bg-card p-4 text-left shadow-card transition-transform duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-97"
    >
      <span
        aria-hidden="true"
        style={{ height: `${pct}%` }}
        className="pointer-events-none absolute inset-x-0 bottom-0 bg-habit-block transition-[height] duration-300 ease-out"
      />

      <div className="relative flex items-center justify-between gap-2">
        <span className="truncate text-sm font-medium text-foreground">{habit.name}</span>
        {habit.running ? (
          <span className="flex items-center gap-1.5 font-mono text-2xs text-signal">
            <span className="size-1.5 animate-pulse rounded-dot bg-signal" />
            <Pause className="size-3" />
          </span>
        ) : met && habit.kind === "good" ? (
          <Check className="size-4 text-signal" />
        ) : habit.metric === "time" ? (
          <Play className="size-3.5 text-muted-foreground transition-colors group-hover:text-foreground" />
        ) : (
          <Plus className="size-3.5 text-muted-foreground transition-colors group-hover:text-foreground" />
        )}
      </div>

      <div className="relative flex items-baseline gap-1 font-mono tabular-nums">
        <span className="text-stat text-foreground">
          {habit.metric === "check" ? (met ? "1" : "0") : habit.current}
        </span>
        <span className="text-xs text-muted-foreground">
          /{habit.target}
          {habit.unit ? ` ${habit.unit}` : ""}
        </span>
      </div>
    </button>
  )
}

export function Landing() {
  const [localNotes] = useState(countLocalNotes)
  const [noteIdx, setNoteIdx] = useState(0)
  const [habits, setHabits] = useState<DemoHabit[]>(INITIAL_HABITS)
  const [activeNb, setActiveNb] = useState(0)

  const note = DEMO_NOTES[noteIdx]
  const allMet = habits.every((h) =>
    h.kind === "good" ? h.current >= h.target : h.current <= h.target,
  )

  function toggleHabit(id: string) {
    setHabits((prev) =>
      prev.map((h) => {
        if (h.id !== id) return h
        if (h.metric === "check") return { ...h, current: h.current >= h.target ? 0 : h.target }
        if (h.metric === "count")
          return { ...h, current: h.current >= h.target ? 0 : h.current + 1 }
        if (h.running) return { ...h, running: false, current: Math.min(h.target, h.current + 5) }
        return { ...h, running: true }
      }),
    )
  }

  return (
    <div id="top" className="fade-in min-h-dvh bg-background text-foreground">
      <header className="w-full border-b border-border/60">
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
        {/* Hero amplio + escena de la app */}
        <section className="pt-14 pb-16 sm:pt-20 sm:pb-20">
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
            <div>
              <h1 className="text-3xl font-light tracking-tighter text-balance text-foreground sm:text-4xl">
                Escribir es fácil.
                <br />
                <span className="text-muted-foreground">Volver a leer, no.</span>
              </h1>
              <p className="mt-4 max-w-[48ch] text-base leading-relaxed text-fg-secondary">
                Notas, repaso diario y hábitos en una sola superficie rápida, diseñada para vivir en
                el teclado.
              </p>
            </div>
            <HeroActions localNotes={localNotes} size="xl" />
          </div>

          <div className="mt-10 overflow-hidden rounded-2xl bg-sunken ring-1 ring-border">
            <div className="grid md:grid-cols-[200px_1fr]">
              <aside className="hidden flex-col justify-between border-r border-sidebar-border bg-sidebar p-4 md:flex">
                <div className="space-y-4">
                  <div className="flex items-center gap-2 px-2 py-1 text-sm font-semibold">
                    <Logo className="size-5" />
                    Octa
                  </div>
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center justify-between rounded-pill bg-sidebar-accent px-3 py-1.5 font-medium text-foreground">
                      <span className="flex items-center gap-2">
                        <LayoutGrid className="size-3.5" />
                        Hoy
                      </span>
                      <span className="font-mono text-2xs text-muted-foreground">G H</span>
                    </div>
                    <div className="flex items-center gap-2 px-3 py-1.5 text-muted-foreground">
                      <BookOpen className="size-3.5" />
                      Notebooks
                    </div>
                    <div className="flex items-center gap-2 px-3 py-1.5 text-muted-foreground">
                      <FileText className="size-3.5" />
                      Nota
                    </div>
                  </div>
                </div>
                <span className="px-2 font-mono text-2xs text-muted-foreground">Modo local</span>
              </aside>

              <div className="p-5 sm:p-7">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <span className="text-base font-semibold tracking-tight">Repaso</span>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-2xs text-muted-foreground">14 días</span>
                    <ComplianceBars todayMet={allMet} />
                  </div>
                </div>

                <article className="flex flex-col justify-between rounded-2xl bg-hero p-6 shadow-hero sm:px-9 sm:py-8">
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <p className="eyebrow truncate">{note.notebook}</p>
                      <div className="flex shrink-0 items-center gap-3 font-mono text-xs text-muted-foreground tabular-nums">
                        <span className="inline-flex items-center gap-1 text-fg-secondary">
                          <Flame className="size-3.5 text-signal" />
                          12
                        </span>
                        <span>
                          {noteIdx + 1}/{DEMO_NOTES.length}
                        </span>
                      </div>
                    </div>

                    <h2
                      key={note.id}
                      className="note-in mt-3 text-display text-foreground max-md:text-2xl"
                    >
                      {note.title}
                    </h2>
                    <p className="mt-2.5 line-clamp-3 max-w-[65ch] text-sm leading-relaxed text-muted-foreground sm:text-base">
                      {note.excerpt}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-foreground/8 pt-4">
                    <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
                      <Kbd>Enter</Kbd>
                      <span>Abrir</span>
                    </div>
                    <div className="flex items-center gap-2 max-sm:w-full">
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon-lg"
                        aria-label="Nota anterior"
                        onClick={() =>
                          setNoteIdx((i) => (i - 1 + DEMO_NOTES.length) % DEMO_NOTES.length)
                        }
                      >
                        <ArrowLeft />
                      </Button>
                      <Button
                        type="button"
                        size="lg"
                        className="max-sm:flex-1"
                        onClick={() => setNoteIdx((i) => (i + 1) % DEMO_NOTES.length)}
                      >
                        Siguiente
                      </Button>
                    </div>
                  </div>
                </article>
              </div>
            </div>
          </div>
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
            <p className="max-w-[40ch] text-sm text-muted-foreground">
              Check, contador o cronómetro. Tocá cualquier tarjeta para ver cómo responde.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {habits.map((h) => (
              <HabitDemoTile key={h.id} habit={h} onToggle={() => toggleHabit(h.id)} />
            ))}
          </div>
        </section>

        {/* Capítulo 02 — Notebooks + Nota */}
        <section id="notebooks" className="border-t border-border py-16 sm:py-20">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <span className="font-mono text-xs text-muted-foreground">02 · NOTEBOOKS Y NOTA</span>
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

          <div className="mt-8 grid gap-4 lg:grid-cols-12">
            <div className="rounded-2xl bg-card p-5 shadow-card lg:col-span-5">
              <span className="eyebrow">Notebooks</span>
              <ul className="mt-4 divide-y divide-border">
                {DEMO_NOTEBOOKS.map((nb, i) => (
                  <li key={nb.id}>
                    <button
                      type="button"
                      onClick={() => setActiveNb(i)}
                      className={cn(
                        "flex w-full cursor-pointer items-center justify-between gap-3 py-3 text-left transition-colors",
                        activeNb === i
                          ? "text-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={cn(
                            "size-2 shrink-0 rounded-dot",
                            nb.status === "active"
                              ? "bg-signal"
                              : nb.status === "paused"
                                ? "bg-warning"
                                : "bg-muted-foreground",
                          )}
                        />
                        <span className="truncate text-sm font-medium">{nb.name}</span>
                      </span>
                      <span className="font-mono text-xs tabular-nums">{nb.pct}%</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col justify-between rounded-2xl bg-hero p-6 shadow-hero lg:col-span-7">
              <div>
                <span className="eyebrow">{DEMO_NOTEBOOKS[activeNb].name}</span>
                <h3 className="mt-3 text-2xl font-light tracking-tight text-foreground">
                  Por qué el log es la fuente de verdad
                </h3>
                <p className="mt-3 max-w-[58ch] text-sm leading-relaxed text-fg-secondary">
                  Todo índice secundario o caché es una proyección derivada de un registro
                  append-only. Si podés reconstruir el estado desde el log, el esquema deja de ser
                  una jaula.
                </p>
                <div className="mt-5 flex items-center gap-3 rounded-xl bg-card px-4 py-3">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-track">
                    <Info className="size-3.5" />
                  </span>
                  <span className="text-xs text-fg-secondary">
                    Atajos <Kbd>/</Kbd> para bloques, tablas, código y LaTeX.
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

      {/* Footer estructurado en columnas (Split) */}
      <footer className="border-t border-border bg-sunken pb-10">
        <div className="mx-auto max-w-[1040px] px-5 sm:px-8">
          <div className="flex flex-col items-start justify-between gap-6 border-b border-border py-12 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-2xl font-normal tracking-tight text-foreground">
                Empezá hoy, sin fricción.
              </h2>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Entrá con código por email o probalo directo en este dispositivo.
              </p>
            </div>
            <HeroActions localNotes={localNotes} size="lg" />
          </div>

          <div className="grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <a href="#top" className="inline-flex items-center gap-2.5 text-foreground">
                <Logo className="size-6" />
                <span className="text-base font-semibold tracking-tight">Octa</span>
              </a>
              <p className="mt-3 max-w-[34ch] text-sm leading-relaxed text-muted-foreground">
                Segundo cerebro personal para escribir notas, repasarlas a diario y sostener tus
                hábitos desde el teclado.
              </p>
            </div>

            <div className="lg:col-span-2">
              <p className="eyebrow">App</p>
              <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
                <li>
                  <a href="#top" className="transition-colors hover:text-foreground">
                    Repaso
                  </a>
                </li>
                <li>
                  <a href="#habitos" className="transition-colors hover:text-foreground">
                    Hábitos
                  </a>
                </li>
                <li>
                  <a href="#notebooks" className="transition-colors hover:text-foreground">
                    Notebooks
                  </a>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-2">
              <p className="eyebrow">Acceso</p>
              <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
                <li>
                  <Link to="/login" className="transition-colors hover:text-foreground">
                    Entrar con email
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setStorageMode("local")}
                    className="cursor-pointer transition-colors hover:text-foreground"
                  >
                    Modo local
                  </button>
                </li>
                <li>
                  <span className="text-muted-foreground/80">Web y Android</span>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-3">
              <p className="eyebrow">Principios</p>
              <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
                <li className="flex items-center justify-between">
                  <span>Sin contraseñas</span>
                  <span className="font-mono text-2xs text-fg-secondary">OTP 8</span>
                </li>
                <li className="flex items-center justify-between">
                  <span>Sin rastreadores</span>
                  <span className="font-mono text-2xs text-signal">Privado</span>
                </li>
                <li>
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1 text-foreground transition-opacity hover:opacity-80"
                  >
                    Ir al login
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="flex flex-col items-start justify-between gap-3 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center">
            <span className="font-mono">© 2026 Octa</span>
            <span className="flex items-center gap-2">
              <span>Hecho para el teclado</span>
              <Kbd>⌘K</Kbd>
            </span>
          </div>
        </div>
      </footer>
    </div>
  )
}
