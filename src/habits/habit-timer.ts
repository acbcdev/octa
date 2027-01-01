import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { dayKey } from "@/core/lib/day"
import { setStored, useStored } from "@/core/hooks/use-stored"
import { deriveHabit, parseDay } from "@/core/store/derive"
import { useHabitLog, useHabits, useSetDay } from "@/habits/habits.api"
import { playDoneSound, unlockSound } from "@/habits/sound"
import type { HabitLogRow } from "@/core/store/types"
import type { Habit } from "@/core/types/database"

// Cronómetro de los hábitos `time`: cuenta para ARRIBA desde lo que ya llevás del período.
// Play sobre 15 minutos sigue en 15 — la base sale de la DB, no de cero.
//
// Un solo timer a la vez, con tres campos en localStorage (estado de UI vivo, no dato de negocio —
// el dato entra en habit_log al pausar o al llegar a la meta).
// startedDay = Día de atribución (CONTEXT.md): TODO el elapsed se acredita al día en que arrancó,
// aunque la pausa caiga pasada la medianoche. Se congela acá al start, no se recalcula al pausar.
type Timer = { habitId: string; startedAt: number; startedDay: string }

// Versión en la clave: si la forma cambia, cambiar la clave descarta lo viejo sin crashear.
const TIMER_KEY = "bita-timer:v1"

// A tap on the running notification's buttons, at the time it happened. The native side has already
// updated the notification and the alarm.
export type TimerCommand = { action: "pause" | "resume"; habitId: string; at: number }

// Puerto de efectos secundarios del Cronómetro (listo para ADR 0029 — Alarma del Cronómetro en
// Capacitor). En web pide permiso/desbloquea audio al arrancar y suena/notifica al terminar; en
// nativo agenda/cancela la alarma local usando el `deadline` calculado sincrónicamente al play.
export type TimerEffects = {
  // `since` = epoch ms from which the visible clock counts (start minus accumulated time).
  onStart: (habit: Habit, deadline: number | null, since: number) => void
  onCancel: () => void
  onFinish: (habit: Habit, totalSeconds: number) => void
  // Calls `handler` once with the taps made while the app was closed (maybe none), then on each new
  // tap. Returns the unsubscribe.
  onCommands?: (handler: (commands: TimerCommand[]) => void) => () => void
}

export const webTimerEffects: TimerEffects = {
  onStart() {
    // El permiso se pide al arrancar el primer cronómetro, no al montar la tira: pedirlo sin que
    // el usuario haya hecho nada es lo que hace que lo denieguen.
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      void Notification.requestPermission()
    }
    // Desbloquea AudioContext dentro del gesto del usuario: sin esto, el beep de onFinish
    // (que corre segundos/minutos después, fuera de la ventana de "transient activation")
    // quedaría silenciado por la autoplay policy.
    unlockSound()
  },
  onCancel() {
    // En web no hay alarma nativa agendada que cancelar (en Capacitor cancela la Alarma).
  },
  onFinish(habit, totalSeconds) {
    playDoneSound()
    // Recibe SEGUNDOS (0011) y muestra minutos: sin heurística de compat — un valor chico
    // ("45 segundos") no puede colarse como "45 min".
    const mins = Math.round(totalSeconds / 60)
    toast.success(`${habit.name} — ${mins} min listos`)
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      const body = `Terminaste tus ${mins} min de ${habit.name}.`
      try {
        // oxlint-disable-next-line no-new -- la notificación es puro efecto, no hay nada que guardar
        new Notification("Octa", { body })
      } catch {
        // Chrome Android tira "Illegal constructor": ahí avisa el APK (ADR 0031), acá queda el toast.
      }
    }
  },
}

export const TimerEffectsContext = createContext<TimerEffects>(webTimerEffects)

function parse(raw: string | null): Timer | null {
  try {
    if (!raw) return null
    const t = JSON.parse(raw) as Timer
    if (typeof t?.habitId !== "string" || typeof t?.startedAt !== "number") return null
    // Fallback de timers viejos sin startedDay (pre habit-timer-attribution): se deriva de
    // startedAt en fecha local, igual que lo habría congelado el play.
    // Un valor que no sea YYYY-MM-DD (vacío, numérico, basura) se recalcula igual.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.startedDay)) t.startedDay = dayKey(new Date(t.startedAt))
    return t
  } catch {
    return null
  }
}

function readTimer(): Timer | null {
  return parse(localStorage.getItem(TIMER_KEY))
}

function useTimer(): Timer | null {
  const raw = useStored(TIMER_KEY)
  return useMemo(() => parse(raw), [raw])
}

// Migración 0011: `amount` y `target` para metric=time son SEGUNDOS.
function elapsedSeconds(t: Timer, now = Date.now()) {
  return Math.floor((now - t.startedAt) / 1000)
}

// Lo que hay en DB (segundos) + lo que va del cronómetro, en segundos.
function shownSeconds(amountSec: number, t: Timer, now = Date.now()) {
  return amountSec + elapsedSeconds(t, now)
}

// mm:ss, y h:mm:ss desde la hora: "90:00" se leía como 90 minutos sin pista de la hora.
export function formatClock(s: number) {
  const pad = (n: number) => String(n).padStart(2, "0")
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`
}

function shownClock(amountSec: number, t: Timer, now = Date.now()) {
  return formatClock(shownSeconds(amountSec, t, now))
}

// Lo que hay que escribir al pausar. `null` = menos de 1s, no hay nada que sumar.
function pausedValue(amountSec: number, t: Timer, now = Date.now()): number | null {
  const s = elapsedSeconds(t, now)
  if (s < 1) return null
  return amountSec + s
}

// Instante exacto (epoch ms) en que el cronómetro cruza la meta del período de startedDay.
// Dos guardas compartidas entre play (onStart) y auto-finish (HabitTimerHost):
//  · sólo un `good` — en un `bad` el target es un TECHO, pasarlo no es "listo";
//  · sólo si venías por debajo — dar play cuando ya llegaste al target (haciendo de más) no se
//    auto-corta ni agenda alarma.
function timerDeadline(habit: Habit, startedTotal: number, startedAt: number): number | null {
  if (habit.kind !== "good" || startedTotal >= habit.target) return null
  return startedAt + (habit.target - startedTotal) * 1000
}

// Pausar escribe en el DÍA DE ATRIBUCIÓN (startedDay): todo el elapsed va al día en que el timer
// arrancó, aunque la pausa caiga pasada la medianoche (spec habit-timer-attribution).
function writePause(
  setDay: ReturnType<typeof useSetDay>,
  log: HabitLogRow[],
  h: Habit,
  t: Timer,
  now = Date.now(),
) {
  const base = log.find((r) => r.habit_id === h.id && r.day === t.startedDay)?.amount ?? 0
  const value = pausedValue(base, t, now)
  if (value !== null) setDay.mutate({ habit: h, day: t.startedDay, value })
}

// Replays taps in one go: between two of them the log on screen may not have the first one yet.
// A pause followed by a resume moves `startedAt` forward by the gap, so the time already counted
// stays in the timer. `pausedAt` set = the timer ended paused at that instant.
export function replayCommands(timer: Timer | null, commands: TimerCommand[]) {
  let current = timer
  let pausedAt: number | null = null
  for (const { action, habitId, at } of commands) {
    if (current && current.habitId !== habitId) continue
    if (action === "pause") {
      if (current && pausedAt === null) pausedAt = at
    } else if (!current) {
      current = { habitId, startedAt: at, startedDay: dayKey(new Date(at)) }
    } else if (pausedAt !== null) {
      current = { ...current, startedAt: current.startedAt + (at - pausedAt) }
      pausedAt = null
    }
  }
  return { timer: current, pausedAt }
}

function useRunningTimerState(effects?: TimerEffects) {
  const ctx = useContext(TimerEffectsContext)
  const fx = effects ?? ctx
  const { data: habits = [] } = useHabits()
  const { data: log = [] } = useHabitLog()
  const setDay = useSetDay()
  const timer = useTimer()

  const running = habits.find((h) => h.id === timer?.habitId)
  // El estado que importa es el del DÍA DE ATRIBUCIÓN: ahí cae la escritura y ahí corre el
  // auto-finish — el período que contiene startedDay, no el de hoy.
  const startedState = useMemo(
    () => (running && timer ? deriveHabit(running, log, parseDay(timer.startedDay)) : null),
    [running, timer, log],
  )

  return { fx, habits, log, setDay, timer, running, startedState }
}

// Host de auto-finish a nivel app (montado una sola vez en Shell, retorna null).
// Corre únicamente el timeout exacto al `deadline` — cero setInterval de 1s, así nunca repinta
// Shell cada segundo y sigue activo en cualquier ruta, en ?focus=1 y en mobile fuera de Hoy.
export function HabitTimerHost({ effects }: { effects?: TimerEffects } = {}) {
  const { fx, habits, log, setDay, timer, running, startedState } = useRunningTimerState(effects)
  // null = still asking the native side. Auto-finish waits: a pending pause changes the total.
  const [commands, setCommands] = useState<TimerCommand[] | null>(fx.onCommands ? null : [])
  const settled = commands?.length === 0
  const deadline =
    running && startedState && timer
      ? timerDeadline(running, startedState.total, timer.startedAt)
      : null

  // Si otra pestaña o un localStorage.clear() externo limpia/reemplaza un timer activo sin pasar
  // por esta pestaña (StorageEvent sólo llega desde otras pestañas; setStored dispara Event(key)),
  // cancelamos la alarma local agendada en este dispositivo.
  const activeStartedAt = useRef<number | null>(timer?.startedAt ?? null)
  useEffect(() => {
    activeStartedAt.current = timer?.startedAt ?? null
  }, [timer?.startedAt])

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== TIMER_KEY && e.key !== null) return
      const prev = activeStartedAt.current
      const curr = readTimer()?.startedAt ?? null
      activeStartedAt.current = curr
      if (prev !== null && prev !== curr) fx.onCancel()
    }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [fx])

  useEffect(
    () => fx.onCommands?.((next) => setCommands((prev) => [...(prev ?? []), ...next])),
    [fx],
  )

  useEffect(() => {
    if (!commands?.length || habits.length === 0) return
    setCommands([])
    const before = readTimer()
    const { timer: next, pausedAt } = replayCommands(before, commands)
    const habit = habits.find((h) => h.id === next?.habitId)
    if (!next || !habit) return
    if (pausedAt !== null) {
      setStored(TIMER_KEY, null)
      writePause(setDay, log, habit, next, pausedAt)
      return
    }
    if (next === before) return
    setStored(TIMER_KEY, JSON.stringify(next))
    const { total } = deriveHabit(habit, log, parseDay(next.startedDay))
    fx.onStart(habit, timerDeadline(habit, total, next.startedAt), next.startedAt - total * 1000)
  }, [commands, habits, log, setDay, fx])

  // Idempotente entre pestañas: relee TIMER_KEY y sólo actúa si `startedAt` coincide. La primera
  // instancia lo limpia; las demás ven null y no escriben ni avisan.
  useEffect(() => {
    if (!settled || deadline === null || !running || !timer || !startedState) return
    let id: ReturnType<typeof setTimeout> | undefined
    const finish = () => {
      if (readTimer()?.startedAt !== timer.startedAt) return
      const now = Date.now()
      if (now < deadline) {
        id = setTimeout(finish, deadline - now)
        return
      }
      const total = shownSeconds(startedState.total, timer, now)
      setStored(TIMER_KEY, null)
      writePause(setDay, log, running, timer, now)
      fx.onFinish(running, total)
    }
    const delay = deadline - Date.now()
    if (delay <= 0) {
      finish()
      return
    }
    id = setTimeout(finish, delay)
    return () => clearTimeout(id)
  }, [settled, deadline, running, timer, startedState, log, setDay, fx])

  return null
}

// Hook de UI para vistas con reloj visible (HabitTiles, MiniTimer): tick de 1s + acción toggle(h).
export function useHabitTimer(effects?: TimerEffects) {
  const { fx, log, setDay, timer, running, startedState } = useRunningTimerState(effects)
  const [, tick] = useState(0)

  // El interval sólo repinta: el transcurrido sale siempre de Date.now() - startedAt, nunca de
  // contar ticks — un tab en background throttlea el interval.
  useEffect(() => {
    if (!timer) return
    const id = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(id)
  }, [timer])

  const shown = startedState && timer ? shownSeconds(startedState.total, timer) : 0
  const clock = startedState && timer ? shownClock(startedState.total, timer) : null

  const toggle = useCallback(
    (h: Habit) => {
      if (timer?.habitId === h.id) {
        writePause(setDay, log, h, timer)
        setStored(TIMER_KEY, null)
        fx.onCancel()
        return
      }
      // Un timer a la vez, pero arrancar otro no pierde lo que iba corriendo.
      if (timer) {
        if (running) writePause(setDay, log, running, timer)
        fx.onCancel()
      }
      const startedAt = Date.now()
      const startedDay = dayKey(new Date(startedAt))
      const nextState = deriveHabit(h, log, parseDay(startedDay))
      const deadline = timerDeadline(h, nextState.total, startedAt)
      setStored(TIMER_KEY, JSON.stringify({ habitId: h.id, startedAt, startedDay }))
      fx.onStart(h, deadline, startedAt - nextState.total * 1000)
    },
    [timer, running, log, setDay, fx],
  )

  return { runningId: running?.id ?? null, shown, clock, toggle }
}
