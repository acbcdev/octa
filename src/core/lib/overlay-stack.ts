import { useEffect } from "react"
import { useLatest } from "@/core/hooks/use-latest"

type OverlayEntry = { close: () => void }

const stack: OverlayEntry[] = []

export function registerOverlay(close: () => void): () => void {
  const entry: OverlayEntry = { close }
  stack.push(entry)
  return () => {
    const idx = stack.lastIndexOf(entry)
    if (idx !== -1) stack.splice(idx, 1)
  }
}

export function closeTopOverlay(): boolean {
  const top = stack.pop()
  if (!top) return false
  top.close()
  return true
}

export function closeAllOverlays(): void {
  while (stack.length > 0) {
    stack.pop()?.close()
  }
}

export function useOverlayBackHandler(open: boolean, onClose: () => void): void {
  const closeRef = useLatest(onClose)

  useEffect(() => {
    if (!open) return
    return registerOverlay(() => closeRef.current())
  }, [open, closeRef])
}
