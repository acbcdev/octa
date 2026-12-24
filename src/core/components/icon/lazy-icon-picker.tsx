import { lazy, Suspense, type ComponentProps } from "react"
import { cn } from "@/core/lib/utils"
import { IconPickerTrigger } from "./icon-picker-trigger"

// Emojis, keywords y buscador pesan ~34 KB gz y solo hacen falta al editar un ícono.
const Picker = lazy(() => import("./icon-picker").then((m) => ({ default: m.IconPicker })))

export function IconPicker(props: ComponentProps<typeof Picker>) {
  return (
    <Suspense
      fallback={
        <IconPickerTrigger
          icon={props.icon}
          className={cn(props.className, "animate-pulse")}
          disabled
          aria-busy
          data-loading
        />
      }
    >
      <Picker {...props} />
    </Suspense>
  )
}
