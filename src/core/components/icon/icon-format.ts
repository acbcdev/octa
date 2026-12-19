import { PRESET_ICONS, type PresetIcon } from "./preset-icons"

// Tintes preset para los íconos lucide (IconPicker): pocos, no custom — así la clase queda
// explícita en el código y Tailwind la genera siempre. El ícono se guarda como
// 'lucide:<Nombre>|<clase>' y se valida al parsear.
export const ICON_TINTS = [
  "text-red-500",
  "text-orange-500",
  "text-amber-500",
  "text-green-500",
  "text-sky-500",
  "text-violet-500",
  "text-pink-500",
] as const

export type IconTint = (typeof ICON_TINTS)[number]

// Mismo orden que ICON_TINTS: bg-* para mostrar el color como dot en el picker.
export const TINT_DOTS = [
  "bg-red-500",
  "bg-orange-500",
  "bg-amber-500",
  "bg-green-500",
  "bg-sky-500",
  "bg-violet-500",
  "bg-pink-500",
] as const

const TINT_SET = new Set<string>(ICON_TINTS)
const IMAGE_PREFIX = /^(?:https?:\/\/|data:image\/)/

export type ParsedIcon =
  | { kind: "lucide"; name: PresetIcon; tint?: IconTint }
  | { kind: "image"; src: string }
  | { kind: "emoji"; value: string }
  | { kind: "empty" }

export function parseIcon(raw: string | null | undefined): ParsedIcon {
  if (!raw) return { kind: "empty" }
  if (raw.startsWith("lucide:")) {
    // `hasOwn` y no un lookup pelado: 'lucide:constructor' devolvería Object.prototype.constructor.
    const [name, tint] = raw.slice(7).split("|")
    if (!Object.hasOwn(PRESET_ICONS, name)) return { kind: "empty" }
    return tint && TINT_SET.has(tint)
      ? { kind: "lucide", name: name as PresetIcon, tint: tint as IconTint }
      : { kind: "lucide", name: name as PresetIcon }
  }
  if (IMAGE_PREFIX.test(raw)) return { kind: "image", src: raw }
  return { kind: "emoji", value: raw }
}

export function formatIcon(icon: ParsedIcon): string | null {
  if (icon.kind === "lucide") {
    return icon.tint ? `lucide:${icon.name}|${icon.tint}` : `lucide:${icon.name}`
  }
  if (icon.kind === "image") return icon.src
  if (icon.kind === "emoji") return icon.value
  return null
}

export function withIconTint(
  raw: string | null | undefined,
  tint: IconTint | null | undefined,
): string | null {
  const parsed = parseIcon(raw)
  if (parsed.kind !== "lucide") return formatIcon(parsed)
  return formatIcon(
    tint && TINT_SET.has(tint)
      ? { kind: "lucide", name: parsed.name, tint }
      : { kind: "lucide", name: parsed.name },
  )
}

export function stripIconTint(raw: string | null | undefined): string | null {
  return withIconTint(raw, null)
}
