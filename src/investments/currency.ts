import { useLocalStorage, type Codec } from "@/core/hooks/use-stored"
import type { Cur } from "@/investments/format"

const codec: Codec<Cur> = {
  parse: (raw) => (raw === "cop" ? "cop" : "usd"),
  serialize: (cur) => cur,
}

// La moneda que va primero en Inversiones, la otra, y cómo cambiarla (Ajustes).
export function useCurrency() {
  const [first, set] = useLocalStorage("bita-currency", codec)
  const second: Cur = first === "usd" ? "cop" : "usd"
  return [first, second, set] as const
}
