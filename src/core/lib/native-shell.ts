import { isNative } from "@/core/lib/native"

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
