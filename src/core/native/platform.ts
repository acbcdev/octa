// El APK inyecta `window.Capacitor` antes de que corra la app. Se lee de ahí y no de
// `@capacitor/core`: importarlo para preguntar metería el runtime nativo en el bundle web.
export function isNative(): boolean {
  const { Capacitor } = window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }
  return Capacitor?.isNativePlatform?.() ?? false
}
