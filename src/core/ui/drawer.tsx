import * as React from "react"
import { Drawer as DrawerPrimitive } from "vaul"

import { cn } from "@/core/lib/utils"
import { useOverlayBackHandler } from "@/core/lib/overlay-stack"

function Drawer({
  open,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Root>) {
  useOverlayBackHandler(Boolean(open && onOpenChange), () => onOpenChange?.(false))
  return (
    <DrawerPrimitive.Root
      data-slot="drawer"
      handleOnly
      repositionInputs={false}
      open={open}
      onOpenChange={onOpenChange}
      {...props}
    />
  )
}

// Drawer dentro de otro Drawer (vaul escala el de abajo en vez de cerrarlo).
function DrawerNested({
  open,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.NestedRoot>) {
  useOverlayBackHandler(Boolean(open && onOpenChange), () => onOpenChange?.(false))
  return (
    <DrawerPrimitive.NestedRoot
      data-slot="drawer"
      handleOnly
      repositionInputs={false}
      open={open}
      onOpenChange={onOpenChange}
      {...props}
    />
  )
}

function DrawerTrigger({ ...props }: React.ComponentProps<typeof DrawerPrimitive.Trigger>) {
  return <DrawerPrimitive.Trigger data-slot="drawer-trigger" {...props} />
}

function DrawerPortal({ ...props }: React.ComponentProps<typeof DrawerPrimitive.Portal>) {
  return <DrawerPrimitive.Portal data-slot="drawer-portal" {...props} />
}

function DrawerClose({ ...props }: React.ComponentProps<typeof DrawerPrimitive.Close>) {
  return <DrawerPrimitive.Close data-slot="drawer-close" {...props} />
}

function DrawerOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Overlay>) {
  return (
    <DrawerPrimitive.Overlay
      data-slot="drawer-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className,
      )}
      {...props}
    />
  )
}

// Safari reduce el viewport visual, no el de layout. Medirlo directamente evita el toggle de
// teclado de Vaul, que puede dejar `bottom` y `height` pegados si se pierde el foco durante el resize.
function trackDrawerViewport(node: HTMLDivElement) {
  const viewport = window.visualViewport
  if (!viewport || node.dataset.vaulDrawerDirection !== "bottom") return

  const update = () => {
    const unzoomed = viewport.scale === 1
    const inset = unzoomed
      ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
      : 0
    node.style.setProperty("--drawer-bottom-inset", `${inset}px`)
    node.style.setProperty("--drawer-visible-height", unzoomed ? `${viewport.height}px` : "100dvh")
  }
  update()
  viewport.addEventListener("resize", update)
  viewport.addEventListener("scroll", update)
  return () => {
    viewport.removeEventListener("resize", update)
    viewport.removeEventListener("scroll", update)
  }
}

function DrawerContent({
  ref,
  className,
  children,
  onInteractOutside,
  onPointerDownOutside,
  onFocusOutside,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Content>) {
  const attach = React.useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return
      const stop = trackDrawerViewport(node)
      const cleanup = typeof ref === "function" ? ref(node) : undefined
      if (ref && typeof ref !== "function") ref.current = node
      return () => {
        stop?.()
        if (typeof cleanup === "function") cleanup()
        else if (typeof ref === "function") ref(null)
        else if (ref) ref.current = null
      }
    },
    [ref],
  )

  function shouldPreventDismiss(target: HTMLElement | null) {
    return !!target?.closest(
      '[data-slot="combobox-content"], [data-slot="combobox-item"], [data-slot="combobox-list"], [data-slot="popover-content"], [data-slot="select-content"]',
    )
  }

  return (
    <DrawerPortal data-slot="drawer-portal">
      <DrawerOverlay />
      <DrawerPrimitive.Content
        ref={attach}
        data-slot="drawer-content"
        // @ts-expect-error - vaul types omit this but runtime needs it for combobox portal
        disableOutsidePointerEvents={false}
        className={cn(
          "group/drawer-content fixed z-50 flex h-auto flex-col touch-auto! bg-popover text-sm text-popover-foreground data-[vaul-drawer-direction=bottom]:inset-x-0 data-[vaul-drawer-direction=bottom]:bottom-[var(--drawer-bottom-inset,0px)] data-[vaul-drawer-direction=bottom]:mt-24 data-[vaul-drawer-direction=bottom]:max-h-[min(95dvh,calc(100dvh-env(safe-area-inset-top)-0.5rem),calc(var(--drawer-visible-height,100dvh)-env(safe-area-inset-top)-0.5rem))] data-[vaul-drawer-direction=bottom]:rounded-t-xl data-[vaul-drawer-direction=bottom]:border-t data-[vaul-drawer-direction=bottom]:pb-[max(0px,calc(env(safe-area-inset-bottom)-var(--drawer-bottom-inset,0px)))] data-[vaul-drawer-direction=left]:inset-y-0 data-[vaul-drawer-direction=left]:left-0 data-[vaul-drawer-direction=left]:w-3/4 data-[vaul-drawer-direction=left]:rounded-r-xl data-[vaul-drawer-direction=left]:border-r data-[vaul-drawer-direction=right]:inset-y-0 data-[vaul-drawer-direction=right]:right-0 data-[vaul-drawer-direction=right]:w-3/4 data-[vaul-drawer-direction=right]:rounded-l-xl data-[vaul-drawer-direction=right]:border-l data-[vaul-drawer-direction=top]:inset-x-0 data-[vaul-drawer-direction=top]:top-0 data-[vaul-drawer-direction=top]:mb-24 data-[vaul-drawer-direction=top]:max-h-[90dvh] data-[vaul-drawer-direction=top]:rounded-b-xl data-[vaul-drawer-direction=top]:border-b data-[vaul-drawer-direction=left]:sm:max-w-sm data-[vaul-drawer-direction=right]:sm:max-w-sm",
          className,
        )}
        {...props}
        onPointerDownOutside={(event) => {
          if (shouldPreventDismiss(event.target as HTMLElement)) {
            event.preventDefault()
            return
          }
          onPointerDownOutside?.(event as never)
        }}
        onFocusOutside={(event) => {
          if (shouldPreventDismiss(event.target as HTMLElement)) {
            event.preventDefault()
            return
          }
          onFocusOutside?.(event as never)
        }}
        onInteractOutside={(event) => {
          if (shouldPreventDismiss(event.target as HTMLElement)) {
            event.preventDefault()
            return
          }
          onInteractOutside?.(event as never)
        }}
      >
        {/* Vaul inyecta touch-action:none en el drawer entero. Reservar el gesto para el asa
            deja el pan y la selección de texto nativos en el resto del contenido. */}
        <DrawerPrimitive.Handle className="hidden! h-11! w-28! shrink-0 touch-none! bg-transparent! opacity-100! group-data-[vaul-drawer-direction=bottom]/drawer-content:grid! place-items-center">
          <span className="absolute inset-0 m-auto block h-1 w-25 rounded-dot bg-muted-foreground/40" />
        </DrawerPrimitive.Handle>
        {children}
      </DrawerPrimitive.Content>
    </DrawerPortal>
  )
}

function DrawerHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="drawer-header"
      className={cn(
        "flex flex-col gap-0.5 p-4 group-data-[vaul-drawer-direction=bottom]/drawer-content:text-center group-data-[vaul-drawer-direction=top]/drawer-content:text-center md:gap-0.5 md:text-left",
        className,
      )}
      {...props}
    />
  )
}

function DrawerFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="drawer-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

function DrawerTitle({ className, ...props }: React.ComponentProps<typeof DrawerPrimitive.Title>) {
  return (
    <DrawerPrimitive.Title
      data-slot="drawer-title"
      className={cn("font-heading text-base font-medium text-foreground", className)}
      {...props}
    />
  )
}

function DrawerDescription({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Description>) {
  return (
    <DrawerPrimitive.Description
      data-slot="drawer-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

// Altura de los drawers de pantalla casi completa (clase literal: Tailwind la detecta acá).
export const DRAWER_TALL = "h-[92dvh]"

export {
  Drawer,
  DrawerNested,
  DrawerPortal,
  DrawerOverlay,
  DrawerTrigger,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerFooter,
  DrawerTitle,
  DrawerDescription,
}
