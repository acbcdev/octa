// Hoy here is the real app in local mode (see seed.ts). The block is portaled into it, so nothing
// in src/ changes. M = phone frame, T = theme.
import "./seed"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { LucideProvider } from "lucide-react"
import { MemoryRouter } from "react-router-dom"
import "@/index.css"
import "../inversiones/picker.css"
import { App } from "@/app"
import { isFloatingMenuOpen, isOverlayOpen } from "@/core/hooks/use-safe-hotkeys"
import { TooltipProvider } from "@/core/ui/tooltip"
import { RepartoBanda, RepartoCuenta, RepartoValor, STATES } from "./block"

const VARIANTS = [
  { name: "Banda", Component: RepartoBanda },
  { name: "Cuenta", Component: RepartoCuenta },
  { name: "Valor", Component: RepartoValor },
]
const params = new URLSearchParams(location.search)
const embedded = params.has("embed")
const indexParam = (key: string, n: number) => {
  const i = Number(params.get(key))
  return i >= 1 && i <= n ? i - 1 : 0
}
const wrap = (i: number, n: number) => (i + n) % n

// Puts `host` between Hábitos and Notebooks. Repeats on DOM changes: Hoy swaps skeletons for content.
function usePlace(host: HTMLElement) {
  useLayoutEffect(() => {
    const place = () => {
      const page = document.querySelector("main [data-section=habitos]")?.parentElement
        ?.parentElement
      const list = [...(page?.children ?? [])].find((el) =>
        el.querySelector("[data-section=notebooks]"),
      )
      if (list && host.nextElementSibling !== list) list.before(host)
    }
    place()
    const observer = new MutationObserver(place)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [host])
}

function Harness() {
  const [variant, setVariant] = useState(() => indexParam("v", VARIANTS.length))
  const [state, setState] = useState(() => indexParam("s", STATES.length))
  const [replay, setReplay] = useState(0)
  const [phone, setPhone] = useState(params.get("m") === "1")
  const [light, setLight] = useState(params.get("t") === "light")
  const [ready, setReady] = useState(false)
  const [host] = useState(() => {
    const el = document.createElement("div")
    el.className = "contents"
    return el
  })
  const items = useRef<(HTMLButtonElement | null)[]>([])
  const highlight = useRef<HTMLSpanElement>(null)
  usePlace(host)

  const query = `v=${variant + 1}&s=${state + 1}${light ? "&t=light" : ""}`

  const moveHighlight = useCallback(() => {
    const el = items.current[variant]
    if (!el || !highlight.current) return
    highlight.current.style.width = `${el.offsetWidth}px`
    highlight.current.style.transform = `translateX(${el.offsetLeft}px)`
  }, [variant])
  useLayoutEffect(moveHighlight, [moveHighlight])
  useEffect(() => {
    window.addEventListener("resize", moveHighlight)
    return () => window.removeEventListener("resize", moveHighlight)
  }, [moveHighlight])
  useEffect(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => setReady(true)))
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle("dark", !light)
    if (!embedded) history.replaceState(null, "", `?${query}${phone ? "&m=1" : ""}`)
  }, [query, light, phone])

  useEffect(() => {
    const actions: Record<string, () => void> = {
      ArrowRight: () => setVariant((v) => wrap(v + 1, VARIANTS.length)),
      ArrowLeft: () => setVariant((v) => wrap(v - 1, VARIANTS.length)),
      ArrowDown: () => setState((s) => wrap(s + 1, STATES.length)),
      ArrowUp: () => setState((s) => wrap(s - 1, STATES.length)),
      r: () => setReplay((r) => r + 1),
      m: () => setPhone((p) => !p),
      t: () => setLight((l) => !l),
    }
    VARIANTS.forEach((_, i) => (actions[i + 1] = () => setVariant(i)))
    // Capture: Hoy also listens to ←/→ (its review queue) and must not see the picker's keys.
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) return
      if (e.metaKey || e.ctrlKey || e.altKey || isOverlayOpen() || isFloatingMenuOpen()) return
      const action = actions[e.key.length === 1 ? e.key.toLowerCase() : e.key]
      if (!action) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (embedded)
        window.parent.document.body.dispatchEvent(
          new KeyboardEvent("keydown", { key: e.key, bubbles: true }),
        )
      else action()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [])

  const { Component } = VARIANTS[variant]
  const stage = (
    <>
      <App />
      {createPortal(
        <TooltipProvider>
          <Component key={`${variant}-${state}-${replay}`} state={STATES[state]} />
        </TooltipProvider>,
        host,
      )}
    </>
  )
  if (embedded) return stage

  return (
    <>
      {phone ? (
        <div className="grid h-dvh place-items-center bg-sunken pb-16">
          <iframe
            key={`${query}-${replay}`}
            title="Vista mobile"
            src={`?${query}&embed`}
            className="h-[min(844px,calc(100dvh-96px))] w-[390px] rounded-2xl ring-1 ring-foreground/20"
          />
        </div>
      ) : (
        stage
      )}
      <nav
        className="proto-picker"
        data-ready={ready ? "" : undefined}
        aria-label="Prototype variants"
      >
        <span ref={highlight} className="proto-picker-highlight" aria-hidden="true" />
        {VARIANTS.map(({ name }, i) => (
          <button
            key={name}
            ref={(el) => {
              items.current[i] = el
            }}
            className="proto-picker-item"
            data-active={i === variant ? "" : undefined}
            aria-current={i === variant ? "true" : undefined}
            onClick={() => setVariant(i)}
          >
            {name}
          </button>
        ))}
        <span className="proto-picker-divider" aria-hidden="true" />
        <div className="proto-picker-state" role="group" aria-label="State (↑/↓)">
          <span
            className="proto-picker-state-label"
            aria-live="polite"
            style={{ minWidth: `${Math.max(...STATES.map((s) => s.length))}ch` }}
          >
            {STATES[state]}
          </span>
          <span className="proto-picker-state-count">
            {state + 1}/{STATES.length}
          </span>
          <span className="proto-picker-state-steps">
            <button
              className="proto-picker-state-step"
              aria-label="Previous state (↑)"
              onClick={() => setState(wrap(state - 1, STATES.length))}
            >
              ▴
            </button>
            <button
              className="proto-picker-state-step"
              aria-label="Next state (↓)"
              onClick={() => setState(wrap(state + 1, STATES.length))}
            >
              ▾
            </button>
          </span>
        </div>
      </nav>
    </>
  )
}

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter>
      <LucideProvider size={16} strokeWidth={1.5}>
        <Harness />
      </LucideProvider>
    </MemoryRouter>
  </QueryClientProvider>,
)
