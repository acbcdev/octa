import type { ComponentType } from "react"
import { ChevronDown, Hand, Zap } from "lucide-react"
import { Button } from "@/core/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/core/ui/dropdown-menu"
import {
  APPROVAL_LEVELS,
  saveApprovalLevel,
  useApprovalLevel,
  type ApprovalLevel,
} from "@/core/agent/provider"
import { cn } from "@/core/lib/utils"

const LEVEL_ICONS: Record<ApprovalLevel, ComponentType<{ className?: string }>> = {
  ask: Hand,
  skip: Zap,
}

// Selector del Nivel de aprobación en el composer; persiste por dispositivo. `skip` se tiñe de
// warning: es el único nivel que escribe sin preguntar (salvo borrar, que siempre pide).
export function ApprovalPicker() {
  const level = useApprovalLevel()
  const current = APPROVAL_LEVELS.find((l) => l.id === level)!
  const risky = level === "skip"
  const Icon = LEVEL_ICONS[level]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label="Nivel de aprobación"
          className={cn("max-w-full justify-start", risky && "text-warning hover:text-warning")}
        >
          <Icon />
          <span className={cn("mono-dim truncate", risky && "text-warning")}>{current.name}</span>
          <ChevronDown className="transition-[rotate] duration-150 ease-out group-aria-expanded/button:rotate-180 motion-reduce:transition-none" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-72 max-w-(--radix-dropdown-menu-content-available-width)"
      >
        <DropdownMenuRadioGroup
          value={level}
          onValueChange={(v) => saveApprovalLevel(v as ApprovalLevel)}
        >
          {APPROVAL_LEVELS.map((l) => {
            const LevelIcon = LEVEL_ICONS[l.id]
            return (
              <DropdownMenuRadioItem
                key={l.id}
                value={l.id}
                className="group/dropdown-menu-item items-center gap-3 px-2 py-2 pr-9"
              >
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-sm bg-muted text-muted-foreground group-focus/dropdown-menu-item:bg-background",
                    l.id === "skip" && "text-warning",
                  )}
                >
                  <LevelIcon className="size-4" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span>{l.name}</span>
                  <span className="text-xs leading-snug text-muted-foreground">{l.desc}</span>
                </span>
              </DropdownMenuRadioItem>
            )
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
