import { BookOpen, type LucideIcon } from "lucide-react"
import { cn } from "@/core/lib/utils"
import { parseIcon } from "./icon-format"
import { PRESET_ICONS } from "./preset-icons"

// Ícono de Notebook o Hábito: 'lucide:<Nombre>' (con tinte opcional), URL o data URL de una
// imagen subida, o un emoji. `fallback` es el ícono de "sin ícono": BookOpen para un notebook,
// otro (p. ej. Target) para un hábito.
export function ItemIcon({
  icon,
  className,
  fallback: Fallback = BookOpen,
}: {
  icon: string | null
  className?: string
  fallback?: LucideIcon
}) {
  const parsed = parseIcon(icon)
  if (parsed.kind === "lucide") {
    const Preset = PRESET_ICONS[parsed.name]
    return <Preset className={cn("size-4 shrink-0", parsed.tint, className)} />
  }
  if (parsed.kind === "image") {
    return (
      <img
        src={parsed.src}
        alt=""
        className={cn("size-4 shrink-0 rounded-sm object-cover", className)}
      />
    )
  }
  if (parsed.kind === "emoji") {
    return <span className={cn("size-4 shrink-0 text-center", className)}>{parsed.value}</span>
  }
  return <Fallback className={cn("size-4 shrink-0", className)} />
}
