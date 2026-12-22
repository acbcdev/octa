import { isNative } from "@/core/lib/native"
import type { WidgetSummary } from "./summary"

type WidgetBridgePlugin = {
  setSummary(options: { json: string }): Promise<void>
  consumePendingRoute?(): Promise<{ route: string | null }>
}

let pluginPromise: Promise<WidgetBridgePlugin | null> | null = null

function loadPlugin(): Promise<WidgetBridgePlugin | null> {
  if (!isNative()) return Promise.resolve(null)
  if (!pluginPromise) {
    pluginPromise = import("@capacitor/core")
      .then(({ registerPlugin }) => registerPlugin<WidgetBridgePlugin>("WidgetBridge"))
      .catch(() => null)
  }
  return pluginPromise
}

export type WidgetPayload = WidgetSummary & {
  icons?: Record<string, string>
}

export async function setWidgetSummary(
  summary: WidgetSummary,
  icons?: Record<string, string>,
): Promise<void> {
  if (!isNative()) return
  const plugin = await loadPlugin()
  if (!plugin?.setSummary) return
  try {
    const payload: WidgetPayload =
      icons && Object.keys(icons).length > 0 ? { ...summary, icons } : summary
    await plugin.setSummary({ json: JSON.stringify(payload) })
  } catch {
    // APK más viejo sin WidgetBridge o método ausente: no-op (ADR 0029).
  }
}

export async function consumePendingWidgetRoute(): Promise<string | null> {
  if (!isNative()) return null
  const plugin = await loadPlugin()
  if (!plugin?.consumePendingRoute) return null
  try {
    const result = await plugin.consumePendingRoute()
    return result?.route ?? null
  } catch {
    return null
  }
}
