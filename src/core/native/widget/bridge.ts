import { isNative } from "@/core/native/platform"
import type { WidgetSummary } from "./summary"

type WidgetBridgePlugin = {
  setSummary(options: { json: string }): Promise<void>
  consumePendingRoute?(): Promise<{ route: string | null }>
}

type PluginBox = { plugin: WidgetBridgePlugin }

let pluginPromise: Promise<PluginBox | null> | null = null

// Capacitor's registerPlugin returns a Proxy that traps every property, including `.then`.
// Returning the Proxy directly from `.then()` triggers JS thenable assimilation and invokes
// `WidgetBridge.then()`, hanging the promise forever. Keep it boxed in a plain object.
function loadPlugin(): Promise<PluginBox | null> {
  if (!isNative()) return Promise.resolve(null)
  if (!pluginPromise) {
    pluginPromise = import("@capacitor/core")
      .then(({ registerPlugin }) => ({
        plugin: registerPlugin<WidgetBridgePlugin>("WidgetBridge"),
      }))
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
  const box = await loadPlugin()
  const plugin = box?.plugin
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
  const box = await loadPlugin()
  const plugin = box?.plugin
  if (!plugin?.consumePendingRoute) return null
  try {
    const result = await plugin.consumePendingRoute()
    return result?.route ?? null
  } catch {
    return null
  }
}
