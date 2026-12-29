import { lazy, Suspense, useEffect, useState } from "react"
import { Navigate, useLocation, useNavigate } from "react-router-dom"
import { Loader2 } from "lucide-react"
import { isNative } from "@/core/native/platform"
import { closeAllOverlays } from "@/core/lib/overlay-stack"
import { consumePendingWidgetRoute } from "@/core/native/widget/bridge"
import { store } from "@/core/store"
import type { AuthUser } from "@/core/store/types"
import { returnTo } from "@/auth/return-to"
import { Shell } from "@/shell/shell"
import { isValidDeepLink, route, ROUTES } from "@/routes"

// Landing, Login y OAuthConsent: quien ya tiene sesión normal nunca los baja.
const Landing = lazy(() => import("@/landing/landing").then((m) => ({ default: m.Landing })))
const Login = lazy(() => import("@/auth/login").then((m) => ({ default: m.Login })))
const OAuthConsent = lazy(() =>
  import("@/auth/oauth-consent").then((m) => ({ default: m.OAuthConsent })),
)
// Solo Android: la web nunca descarga este chunk.
const NativeShell = lazy(() =>
  import("@/shell/native-shell").then((m) => ({ default: m.NativeShell })),
)

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [pendingRoute, setPendingRoute] = useState<string | null>(null)
  const { pathname, search } = useLocation()
  const navigate = useNavigate()

  // El seam de auth es del Store, no de Supabase: en modo local `getUser()` resuelve enseguida con
  // el usuario del navegador y nunca se ve el Login.
  useEffect(() => {
    store.auth.getUser().then((u) => {
      setUser(u)
      setLoading(false)
    })
    return store.auth.onChange(setUser)
  }, [])

  // Deep links de widgets nativos (cold start + warm start): viven por encima del gate de auth
  // para que un tap sin sesión o mientras `loading` está activo preserve el destino en `?next=`.
  useEffect(() => {
    if (!isNative()) return
    let active = true

    void consumePendingWidgetRoute().then((nextRoute) => {
      if (active && isValidDeepLink(nextRoute)) {
        setPendingRoute(nextRoute)
      }
    })

    const onNavigate = (event: Event) => {
      const nextRoute = (event as CustomEvent<unknown>).detail
      if (isValidDeepLink(nextRoute)) {
        setPendingRoute(nextRoute)
      }
    }
    window.addEventListener("octa:navigate", onNavigate)

    return () => {
      active = false
      window.removeEventListener("octa:navigate", onNavigate)
    }
  }, [])

  const onLogin = pathname === ROUTES.login

  useEffect(() => {
    if (loading || !pendingRoute) return
    if (!user) {
      const target = route.login(pendingRoute)
      if (pathname + search === target) {
        setPendingRoute(null)
      } else if (onLogin) {
        navigate(target, { replace: true })
      }
      return
    }
    setPendingRoute(null)
    closeAllOverlays()
    navigate(pendingRoute)
    // Con Hoy ya abierto y scrolleado, navegar a "/" no mueve nada: el widget de Repaso va al tope.
    if (pendingRoute === ROUTES.home) document.querySelector("main")?.scrollTo?.({ top: 0 })
  }, [loading, user, pendingRoute, onLogin, pathname, search, navigate])

  if (loading) return null
  // Web sin sesión: `/` muestra la landing pública; `/login` es la puerta de auth; cualquier otra
  // ruta cae en `/login?next=<adónde iba>` para preservar deep links. En Android nativo todo sin
  // sesión va directo a `/login`.
  if (!user) {
    if (!isNative() && !pendingRoute && pathname === ROUTES.home) {
      return (
        <Suspense fallback={null}>
          <Landing />
        </Suspense>
      )
    }
    if (!onLogin) {
      const next = pendingRoute ?? pathname + search
      return <Navigate to={route.login(next)} replace />
    }
    return (
      <Suspense fallback={null}>
        <Login />
      </Suspense>
    )
  }
  if (onLogin) {
    return <Navigate to={returnTo(search)} replace />
  }
  if (pathname === ROUTES.oauthConsent) {
    return (
      <Suspense fallback={null}>
        <OAuthConsent />
      </Suspense>
    )
  }
  if (!isNative()) return <Shell user={user} />
  // La app espera al adapter: un play antes de que cargue no programaría la alarma nativa.
  return (
    <Suspense
      fallback={
        <div role="status" aria-label="Cargando" className="grid h-dvh place-items-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <NativeShell>
        <Shell user={user} />
      </NativeShell>
    </Suspense>
  )
}
