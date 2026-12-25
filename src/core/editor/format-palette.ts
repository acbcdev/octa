// Paleta fija de 8, tipo Notion: cada ficha tiene su color de letra y de fondo como var() —
// el hex concreto lo define index.css según el tema. El export .md los pierde, aceptado (ADR 0018).
export const PALETTE = [
  { name: "Gris", text: "var(--p-gray)", bg: "var(--p-gray-hl)" },
  { name: "Marrón", text: "var(--p-brown)", bg: "var(--p-brown-hl)" },
  { name: "Naranja", text: "var(--p-orange)", bg: "var(--p-orange-hl)" },
  { name: "Amarillo", text: "var(--p-yellow)", bg: "var(--p-yellow-hl)" },
  { name: "Verde", text: "var(--p-green)", bg: "var(--p-green-hl)" },
  { name: "Azul", text: "var(--p-blue)", bg: "var(--p-blue-hl)" },
  { name: "Violeta", text: "var(--p-violet)", bg: "var(--p-violet-hl)" },
  { name: "Rojo", text: "var(--p-red)", bg: "var(--p-red-hl)" },
] as const
