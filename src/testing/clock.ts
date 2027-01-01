// Reloj del modo de prueba. Arranca detenido: la hora sólo cambia cuando alguien la mueve.
//
// Los timers siguen corriendo con el tiempo real (si no, la app entera se quedaría quieta), y además
// `advance` dispara los que vencen en el salto, una vez cada uno: es lo que pasa al abrir una laptop
// que estuvo dormida.

export type Clock = {
  now(): Date
  // Duración ("90s", "25m", "3h", "2d", "1w") o milisegundos. Días y semanas son de calendario.
  advance(by: string | number): Date
  set(when: string | number | Date): Date
  // Deja correr la hora desde donde está, o la vuelve a detener.
  run(): void
  freeze(): void
  running(): boolean
  uninstall(): void
}

type Pending = { due: number; every: number | null; call: () => void }

const MS = { s: 1000, m: 60_000, h: 3_600_000 }

function after(from: number, by: string | number): number {
  if (typeof by === "number") {
    if (Number.isFinite(by) && by >= 0) return from + by
  } else {
    const [, n, unit] = /^(\d+)([smhdw])$/.exec(by) ?? []
    if (unit === "d" || unit === "w") {
      const date = new Date(from)
      return date.setDate(date.getDate() + Number(n) * (unit === "w" ? 7 : 1))
    }
    if (unit) return from + Number(n) * MS[unit as keyof typeof MS]
  }
  throw new Error(`Duración inválida: ${by}. Ejemplos: 90s, 25m, 3h, 2d, 1w`)
}

// "2026-03-02" = las 9:00 de ese día, hora local; con hora, tal cual.
export function parseInstant(when: string | number | Date): number {
  const at =
    typeof when === "string" && /^\d{4}-\d{2}-\d{2}$/.test(when)
      ? new Date(`${when}T09:00`).getTime()
      : new Date(when).getTime()
  if (Number.isNaN(at)) throw new Error(`Fecha inválida: ${when}. Ejemplo: 2026-03-02T09:00`)
  return at
}

export function installClock(start: number, { running = false } = {}): Clock {
  const real = {
    Date: globalThis.Date,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
  }
  let base = start
  let since: number | null = running ? real.Date.now() : null
  const ms = () => (since === null ? base : base + real.Date.now() - since)

  const pending = new Map<unknown, Pending>()
  const schedule =
    (native: typeof setTimeout | typeof setInterval, repeats: boolean) =>
    (fn: unknown, delay = 0, ...args: unknown[]) => {
      if (typeof fn !== "function") return native(fn as () => void, delay)
      const entry: Pending = {
        due: ms() + delay,
        every: repeats ? delay : null,
        call: () => fn(...args),
      }
      const id = native(() => {
        if (repeats) entry.due = ms() + delay
        else pending.delete(id)
        entry.call()
      }, delay)
      pending.set(id, entry)
      return id
    }
  const cancel = (native: typeof clearTimeout) => (id: Parameters<typeof clearTimeout>[0]) => {
    pending.delete(id)
    native(id)
  }

  const move = (to: number) => {
    const forward = to > ms()
    base = to
    if (since !== null) since = real.Date.now()
    if (forward) {
      const due = [...pending]
        .filter(([, p]) => p.due <= to)
        .toSorted(([, a], [, b]) => a.due - b.due)
      for (const [id, entry] of due) {
        // Uno anterior pudo haberlo cancelado.
        if (!pending.has(id)) continue
        if (entry.every === null) cancel(real.clearTimeout)(id as number)
        else entry.due = to + entry.every
        entry.call()
      }
    }
    return new real.Date(to)
  }

  Object.assign(globalThis, {
    Date: new Proxy(real.Date, {
      construct: (target, args, self) =>
        Reflect.construct(target, args.length ? args : [ms()], self),
      apply: () => new real.Date(ms()).toString(),
      get: (target, key) => (key === "now" ? ms : Reflect.get(target, key)),
    }),
    setTimeout: schedule(real.setTimeout, false),
    setInterval: schedule(real.setInterval, true),
    clearTimeout: cancel(real.clearTimeout),
    clearInterval: cancel(real.clearInterval),
  })

  return {
    now: () => new real.Date(ms()),
    advance: (by) => move(after(ms(), by)),
    set: (when) => move(parseInstant(when)),
    run() {
      since ??= real.Date.now()
    },
    freeze() {
      base = ms()
      since = null
    },
    running: () => since !== null,
    uninstall: () => void Object.assign(globalThis, real),
  }
}
