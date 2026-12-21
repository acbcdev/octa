// Fecha local (no UTC): la racha se cuenta en los días del usuario, no del servidor.
// Separado de `day.ts` para que las tools puras (`agentTools`) se importen desde Deno sin React.
export function dayKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
