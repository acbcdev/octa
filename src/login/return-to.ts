import type { To } from "react-router-dom"

// El parámetro viene de la URL, no de auth. Solo se aceptan rutas dentro de la app.
export function returnTo(search: string): To {
  const next = new URLSearchParams(search).get("next")
  if (!next?.startsWith("/") || next.startsWith("//")) return "/"

  const base = "https://octa.invalid"
  try {
    const target = new URL(next, base)
    if (
      target.origin !== base ||
      target.pathname.startsWith("//") ||
      /^\/login\/*$/i.test(target.pathname)
    )
      return "/"
    return { pathname: target.pathname, search: target.search, hash: target.hash }
  } catch {
    return "/"
  }
}
