import { useCallback } from "react"
import { useLocalStorage, type Codec } from "@/core/lib/hooks/use-stored"

// Escalas en index.css ([data-radius]). Smooth = default = la Forma D original. La escala se
// repite acá para dibujar la esquina real de cada opción (24px × escala).
export const RADII = [
  ["sharp", "Sharp", 0],
  ["slight", "Slight", 0.3],
  ["medium", "Medium", 0.6],
  ["smooth", "Smooth", 1],
  ["curved", "Curved", 1.5],
] as const

export type Radius = (typeof RADII)[number][0]

const KEY = "bita-radius"
const VALID_RADII = new Set<string>(RADII.map(([id]) => id))

const codec: Codec<Radius> = {
  parse: (raw) => (raw && VALID_RADII.has(raw) ? (raw as Radius) : "smooth"),
  serialize: (v) => v,
}

function applyRadius(radius: Radius) {
  document.documentElement.dataset.radius = radius
}

// `storage` sólo dispara en las OTRAS pestañas. `useLocalStorage` sincroniza el valor React;
// el atributo `data-radius` vive fuera de React y lo actualiza este listener de módulo.
window.addEventListener("storage", (e) => {
  if (e.key === KEY || e.key === null) applyRadius(codec.parse(e.newValue))
})

export function useRadius() {
  const [radius, setStoredRadius] = useLocalStorage(KEY, codec)
  const setRadius = useCallback(
    (next: Radius) => {
      setStoredRadius(next)
      applyRadius(next)
    },
    [setStoredRadius],
  )
  return [radius, setRadius] as const
}
