// Lo que comparten la sección de Hoy y la pantalla de Inversiones. Aparte de overview.tsx: importarlo de
// ahí metía la pantalla entera en la carga inicial.
export const FOCUS = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50"

export function Excluded({ names }: { names: string[] }) {
  if (names.length === 0) return null
  return <span className="font-sans text-xs text-muted-foreground">sin {names.join(", ")}</span>
}
