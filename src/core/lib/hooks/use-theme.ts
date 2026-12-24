import { useCallback, useEffect } from "react"
import { flushSync } from "react-dom"
import { useLocalStorage, type Codec } from "@/core/lib/hooks/use-stored"
import { isNative } from "@/core/lib/native"
import { setSystemBarStyle } from "@/core/lib/native-shell"

const KEY = "bita-theme"
// Mismo default que el script de index.html (antes del primer paint): oscuro salvo "light".
const codec: Codec<boolean> = {
  parse: (raw) => raw !== "light",
  serialize: (v) => (v ? "dark" : "light"),
}

function readStoredDark(): boolean {
  try {
    return codec.parse(localStorage.getItem(KEY))
  } catch {
    return true
  }
}

function syncNativeSystemBars(dark: boolean) {
  if (isNative()) void setSystemBarStyle(dark)
}

// Clase `dark` + barra de estado del navegador (valores de --background en index.css) + barras nativas.
function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark)
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta) meta.content = dark ? "#131315" : "#f3f3f0"
  syncNativeSystemBars(dark)
}

// Sincroniza las barras nativas al arrancar el módulo (incluso en /login antes de montar Shell).
syncNativeSystemBars(readStoredDark())

// `storage` sólo dispara en las OTRAS pestañas. useStored sincroniza el VALOR (re-render), pero
// la clase `dark`, el meta y las barras nativas viven fuera de React: los aplica este listener,
// uno de módulo y no uno por consumidor. `key === null` = localStorage.clear() en otra pestaña.
window.addEventListener("storage", (e) => {
  if (e.key === KEY || e.key === null) applyTheme(codec.parse(e.newValue))
})

// El efecto en el DOM vive en toggle, no en un effect: corre una vez por click, no por consumidor.
export function useTheme() {
  const [dark, setDark] = useLocalStorage(KEY, codec)
  useEffect(() => {
    syncNativeSystemBars(readStoredDark())
  }, [])
  const toggle = useCallback(() => {
    const flip = () => {
      setDark(!dark)
      applyTheme(!dark)
    }
    // View Transition nativa: cross-fade del root entre temas. Sin soporte o con reduced-motion, cambio seco.
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches)
      return flip()
    document.startViewTransition(() => flushSync(flip))
  }, [dark, setDark])
  return [dark, toggle] as const
}
