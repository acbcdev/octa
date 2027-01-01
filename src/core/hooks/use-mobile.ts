import * as React from "react"

const MOBILE_BREAKPOINT = 768

export function useIsBelow(breakpoint: number) {
  // Síncrono: app sólo cliente. Con `undefined` inicial el primer render era siempre "desktop".
  const [below, setBelow] = React.useState(() => window.innerWidth < breakpoint)

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${breakpoint - 1}px)`)
    const onChange = () => {
      setBelow(window.innerWidth < breakpoint)
    }
    mql.addEventListener("change", onChange)
    setBelow(window.innerWidth < breakpoint)
    return () => mql.removeEventListener("change", onChange)
  }, [breakpoint])

  return below
}

export function useIsMobile() {
  return useIsBelow(MOBILE_BREAKPOINT)
}
