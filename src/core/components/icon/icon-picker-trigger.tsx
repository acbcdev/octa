import type { ComponentProps } from "react"
import { Smile } from "lucide-react"
import { Button } from "@/core/ui/button"
import { cn } from "@/core/lib/utils"
import { ItemIcon } from "./item-icon"

// El botón que abre el picker. Aparte del picker para que el loading lo dibuje idéntico.
export function IconPickerTrigger({
  icon,
  className,
  ...props
}: ComponentProps<typeof Button> & { icon: string | null }) {
  return (
    <Button
      type="button"
      variant="secondary"
      size="icon"
      aria-label="Icono del notebook"
      className={cn("size-10 text-muted-foreground", className)}
      {...props}
    >
      {icon ? (
        <ItemIcon icon={icon} className="size-6.5 text-2xl leading-none" />
      ) : (
        <Smile className="size-5.5" />
      )}
    </Button>
  )
}
