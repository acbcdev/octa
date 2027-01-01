import { isNative } from "@/core/native/platform"

// Las notificaciones de Google Wallet que guardó el APK (WalletNotifications.kt). En la web, o con un APK
// anterior, no hay nada que leer.

export type WalletNotice = { key: string; title: string; text: string; at: number }

type WalletPlugin = {
  status(): Promise<{ enabled: boolean }>
  openSettings(): Promise<void>
  openAppInfo(): Promise<void>
  list(): Promise<{ notices: WalletNotice[] }>
  remove(options: { keys: string[] }): Promise<void>
  addListener(event: "walletNotice", listener: () => void): Promise<{ remove: () => Promise<void> }>
}

// En una caja: el Proxy de Capacitor también responde a `.then` y colgaría la promesa (ver bridge.ts).
let loading: Promise<{ plugin: WalletPlugin } | null> | null = null

function load() {
  if (!isNative()) return Promise.resolve(null)
  loading ??= import("@capacitor/core")
    .then(({ Capacitor, registerPlugin }) =>
      Capacitor.isPluginAvailable("WalletNotifications")
        ? { plugin: registerPlugin<WalletPlugin>("WalletNotifications") }
        : null,
    )
    .catch(() => null)
  return loading
}

// null = este dispositivo no puede.
export async function walletAccess(): Promise<boolean | null> {
  const box = await load()
  return box ? (await box.plugin.status()).enabled : null
}

export async function openWalletAccess() {
  await (await load())?.plugin.openSettings()
}

export async function openAppInfo() {
  await (await load())?.plugin.openAppInfo()
}

export async function walletNotices(): Promise<WalletNotice[]> {
  const box = await load()
  return box ? (await box.plugin.list()).notices : []
}

// Recién después de guardarlas: lo que no se quitó vuelve la próxima vez.
export async function removeWalletNotices(keys: string[]) {
  await (await load())?.plugin.remove({ keys })
}

export function onWalletNotice(listener: () => void): () => void {
  let stopped = false
  const handle = load().then((box) =>
    stopped ? null : box?.plugin.addListener("walletNotice", listener),
  )
  return () => {
    stopped = true
    void handle.then((h) => h?.remove())
  }
}
