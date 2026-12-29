import { useSyncExternalStore } from "react"
import { useHotkeys, type Options } from "react-hotkeys-hook"

const OVERLAY_FOCUS_SELECTOR =
  '[role="dialog"], [role="alertdialog"], [data-slot="drawer-content"], [data-slot="dialog-content"], [data-hotkeys-block]'
const OVERLAY_OPEN_SELECTOR =
  '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'
const FLOATING_MENU_SELECTOR = '[data-slot="popover-content"], [role="menu"], [role="listbox"]'

// Chequeo imperativo de si hay un overlay modal abierto o el foco está dentro de un contenedor
// bloqueante (`data-hotkeys-block` = editor inline sin overlay como NotebookEditCard).
export function isOverlayOpen(): boolean {
  const el = document.activeElement as HTMLElement | null
  const inOverlay = !!el?.closest(OVERLAY_FOCUS_SELECTOR)
  // Fallback por si el foco aún está en el trigger (1 frame después de abrir)
  const anyOpen = !!document.querySelector(OVERLAY_OPEN_SELECTOR)
  return inOverlay || anyOpen
}

// Chequeo imperativo de si hay un popover, menú o listbox flotante abierto (excluye dialogs para
// superficies que ya viven dentro de un Dialog, como el editor de Skills dentro de Ajustes).
export function isFloatingMenuOpen(): boolean {
  return !!document.querySelector(FLOATING_MENU_SELECTOR)
}

// Store compartido a nivel de módulo: un solo MutationObserver + 2 listeners de foco en lugar de
// uno por instancia de useSafeHotkeys. Se engancha al montar el primer suscriptor y se desconecta
// al desmontar el último.
let blocked = false
let observer: MutationObserver | null = null
const listeners = new Set<() => void>()

function recompute() {
  const next = isOverlayOpen()
  if (next === blocked) return
  blocked = next
  listeners.forEach((l) => l())
}

function attach() {
  blocked = isOverlayOpen()
  document.addEventListener("focusin", recompute)
  document.addEventListener("focusout", recompute)
  // Solo data-state, no class/style -> evita el freeze anterior
  observer = new MutationObserver(recompute)
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-state"],
  })
}

function detach() {
  observer?.disconnect()
  observer = null
  document.removeEventListener("focusin", recompute)
  document.removeEventListener("focusout", recompute)
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) attach()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) detach()
  }
}

function getSnapshot(): boolean {
  return listeners.size === 0 ? isOverlayOpen() : blocked
}

// Enter sobre un link del contenido es del link, no de la pantalla. Los de la barra lateral no
// cuentan: tras un click el foco se queda ahí, y Enter tiene que seguir siendo de la pantalla.
const onContentLink = (e: KeyboardEvent) =>
  e.key === "Enter" && e.target instanceof Element && !!e.target.closest("main a[href]")

// Wrapper sobre react-hotkeys-hook que bloquea el atajo cuando el foco está
// dentro de un overlay modal (Dialog/AlertDialog/Drawer) o cuando cualquier
// dialog está abierto (Radix porteado). NO pasar `enabled` como función que lea el
// DOM en el keydown: en react-hotkeys-hook v5 `preventDefault` corre antes de ese chequeo y las
// secuencias (`h>N`, `g>N`) nunca lo consultan.
export function useSafeHotkeys(
  keys: string,
  callback: (e: KeyboardEvent) => void,
  options?: Options,
  deps?: unknown[],
) {
  const isBlocked = useSyncExternalStore(subscribe, getSnapshot)
  const enabled = (options?.enabled ?? true) && !isBlocked
  // Antes del `preventDefault` de la librería, así el browser todavía abre el link.
  const ignoreEventWhen = (e: KeyboardEvent) => onContentLink(e) || !!options?.ignoreEventWhen?.(e)
  return useHotkeys(keys, callback, { ...options, enabled, ignoreEventWhen }, deps as never)
}
