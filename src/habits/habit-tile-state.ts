import { meets } from "@/core/store/derive"
import { displayAmount, displayTarget, unit } from "@/habits/habits"
import { formatClock } from "@/habits/habit-timer"
import type { Habit } from "@/core/types/database"

// Los tres estados vivos de un `time`. "Pausado" NO es un dato nuevo: pausar ya escribe los
// minutos en habit_log y borra el cronómetro (habit-timer.ts), así que sale de lo que ya hay —
// algo hecho, nada corriendo, y todavía falta. Sin campo nuevo y sin migración.
export type Run = { running: boolean; clock: string | null; paused: boolean }

// Estado visual del tile (spec "Hábito"). Una sola señal: verde = cumplido/vivo, rojo = te
// pasaste — solo en texto e ícono, nunca relleno (ADR 0023).
export type Tone = "over" | "done" | "clean" | "off" | "idle"

export type HabitTileModel = {
  tone: Tone
  toneClass: string
  block: number
  run: Run
  quickLabel: string
  valueText: string
  subText: string
  checked: boolean
  zeroCeiling: boolean
}

const TONE_CLASS: Record<Tone, string> = {
  over: "text-destructive",
  done: "text-signal",
  clean: "",
  off: "text-muted-foreground",
  idle: "",
}

export const tileTone = (h: Habit, total: number, met: boolean): Tone => {
  if (h.kind === "bad") {
    if (!met) return "over"
    return total === 0 ? "clean" : "idle"
  }
  if (met) return "done"
  return total === 0 ? "off" : "idle"
}

// Tres gestos, tres verbos. "Cortar" mentía: el click sobre un cronómetro corriendo GUARDA los
// minutos y pausa, no descarta nada.
export const quickLabel = (h: Habit, r: Run) =>
  r.running
    ? `Pausar ${h.name}`
    : r.paused
      ? `Reanudar ${h.name}`
      : h.kind === "bad"
        ? `Registrar recaída de ${h.name}`
        : `Registrar ${h.name}`

// Modelo único de presentación para Card (HabitTile), List (HabitListRow) y HabitZoom.
// Concentra tonos ADR 0023, `zeroCeiling` (omite `/0` en bad con techo cero) y reloj pausado.
export function habitTileState(
  h: Habit,
  total: number,
  running: boolean,
  clock: string | null,
): HabitTileModel {
  const met = meets(h.kind, total, h.target)
  const tone = tileTone(h, total, met)
  const pct = Math.min(100, (total / Math.max(h.target, 1)) * 100)
  const block = tone === "over" ? 0 : tone === "done" ? 100 : pct
  const paused = h.metric === "time" && !running && total > 0 && !met
  const run: Run = {
    running,
    clock: clock ?? (running || paused ? formatClock(total) : null),
    paused,
  }
  const zeroCeiling = h.kind === "bad" && displayTarget(h) === 0
  const checked = h.metric === "check" && total > 0
  const valueText = h.metric === "check" ? "" : (run.clock ?? String(displayAmount(h, total)))
  const subText = h.metric === "check" || zeroCeiling ? "" : `/${displayTarget(h)}${unit(h)}`

  return {
    tone,
    toneClass: TONE_CLASS[tone],
    block,
    run,
    quickLabel: quickLabel(h, run),
    valueText,
    subText,
    checked,
    zeroCeiling,
  }
}
