import { isNative } from "@/core/native/platform"

// Frontera única del shell nativo: carga plugins de Capacitor solo por importación diferida
// detrás de `isNative()` y degrada silenciosamente a no-op en web o APKs viejos (ADR 0029).
export async function setSystemBarStyle(dark: boolean): Promise<void> {
  if (!isNative()) return
  try {
    const { SystemBars, SystemBarsStyle } = await import("@capacitor/core")
    if (!SystemBars?.setStyle) return
    await SystemBars.setStyle({
      style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
    })
  } catch {
    // APK anterior sin SystemBars o método ausente: no-op (ADR 0029).
  }
}

export function onNativeBack(handler: () => void): () => void {
  if (!isNative()) return () => {}
  let disposed = false
  let handle: { remove: () => Promise<void> } | null = null

  void (async () => {
    try {
      const { App } = await import("@capacitor/app")
      if (disposed || !App?.addListener) return
      const listener = await App.addListener("backButton", () => {
        if (!disposed) handler()
      })
      if (disposed) {
        await listener.remove()
      } else {
        handle = listener
      }
    } catch {
      // APK anterior sin @capacitor/app o método ausente: no-op (ADR 0029).
    }
  })()

  return () => {
    disposed = true
    const current = handle
    handle = null
    if (current) {
      void current.remove().catch(() => {})
    }
  }
}

export async function minimizeNativeApp(): Promise<void> {
  if (!isNative()) return
  try {
    const { App } = await import("@capacitor/app")
    if (!App?.minimizeApp) return
    await App.minimizeApp()
  } catch {
    // APK anterior sin @capacitor/app o método ausente: no-op (ADR 0029).
  }
}
