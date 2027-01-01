// Azar con semilla para el modo de prueba: la misma semilla da siempre la misma secuencia.

export type Rng = {
  next(): number // [0, 1)
  int(min: number, max: number): number // ambos incluidos
  chance(p: number): boolean
  pick<T>(items: readonly T[]): T
  state(): number
}

// mulberry32: chico, rápido y con el estado en un solo entero, que es lo que se guarda al recargar.
export function seeded(seed: number): Rng {
  let s = seed >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), s | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1))
  return {
    next,
    int,
    chance: (p) => next() < p,
    pick: (items) => items[int(0, items.length - 1)],
    state: () => s,
  }
}

// Una semilla propia por nombre: pedir más números para una cosa no corre los de otra.
export function subSeed(seed: number, name: string) {
  let h = seed >>> 0 || 1
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0
  return h
}

const hex = (n: number, length: number) => n.toString(16).padStart(length, "0")

function uuid(rng: Rng): ReturnType<typeof crypto.randomUUID> {
  const part = (length: number) => hex(rng.int(0, 16 ** length - 1), length)
  return `${part(8)}-${part(4)}-4${part(3)}-${hex(rng.int(8, 11), 1)}${part(3)}-${part(12)}`
}

// Reemplaza `Math.random` y `crypto.randomUUID`. Devuelve cómo deshacerlo.
export function installRandom(rng: Rng) {
  const random = Math.random
  const own = Object.getOwnPropertyDescriptor(crypto, "randomUUID")
  Math.random = rng.next
  Object.defineProperty(crypto, "randomUUID", {
    configurable: true,
    writable: true,
    value: () => uuid(rng),
  })
  return () => {
    Math.random = random
    if (own) Object.defineProperty(crypto, "randomUUID", own)
    else delete (crypto as Partial<Crypto>).randomUUID
  }
}
