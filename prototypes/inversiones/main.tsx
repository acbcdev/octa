import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import { LucideProvider } from "lucide-react"
import "@/index.css"
import "./picker.css"
import { isFloatingMenuOpen, isOverlayOpen } from "@/core/hooks/use-safe-hotkeys"
import { TooltipProvider } from "@/core/ui/tooltip"
import { STATES } from "./data"
import { Frame } from "./shared"
import { AlLado } from "./fusion"
import { Origen } from "./origen"
import { Panel } from "./panel"

const VARIANTS = [
  { name: "Origen", Component: Origen },
  { name: "Panel", Component: Panel },
  { name: "Al lado", Component: AlLado },
]
const params = new URLSearchParams(location.search)
const embedded = params.has("embed")
const indexParam = (key: string, n: number) => {
  const i = Number(params.get(key))
  return i >= 1 && i <= n ? i - 1 : 0
}
const wrap = (i: number, n: number) => (i + n) % n

function App() {
  const [variant, setVariant] = useState(() => indexParam("v", VARIANTS.length))
  const [state, setState] = useState(() => indexParam("s", STATES.length))
  const [replay, setReplay] = useState(0)
  const [mobile, setMobile] = useState(params.get("m") === "1")
  const [light, setLight] = useState(params.get("t") === "light")
  const [ready, setReady] = useState(false)
  const items = useRef<(HTMLButtonElement | null)[]>([])
  const highlight = useRef<HTMLSpanElement>(null)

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
    if (!embedded) history.replaceState(null, "", `?${query}${mobile ? "&m=1" : ""}`)
  }, [query, light, mobile])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return
      if (isOverlayOpen() || isFloatingMenuOpen()) return
      if (embedded) {
        // Keys pressed inside the phone frame still drive the picker outside.
        window.parent.document.body.dispatchEvent(
          new KeyboardEvent("keydown", { key: e.key, bubbles: true }),
        )
        if (e.key.startsWith("Arrow")) e.preventDefault()
        return
      }
      const n = Number(e.key)
      if (n >= 1 && n <= VARIANTS.length) setVariant(n - 1)
      else if (e.key === "ArrowRight") setVariant((v) => wrap(v + 1, VARIANTS.length))
      else if (e.key === "ArrowLeft") setVariant((v) => wrap(v - 1, VARIANTS.length))
      else if (e.key === "ArrowDown") {
        e.preventDefault()
        setState((s) => wrap(s + 1, STATES.length))
      } else if (e.key === "ArrowUp") {
        e.preventDefault()
        setState((s) => wrap(s - 1, STATES.length))
      } else if (e.key.toLowerCase() === "r") setReplay((r) => r + 1)
      else if (e.key.toLowerCase() === "m") setMobile((m) => !m)
      else if (e.key.toLowerCase() === "t") setLight((l) => !l)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  const { Component } = VARIANTS[variant]
  const stage = (
    <Frame>
      <Component key={`${variant}-${state}-${replay}`} state={STATES[state]} />
    </Frame>
  )
  if (embedded) return stage

  return (
    <>
      {mobile ? (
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
        <span className="proto-picker-divider" aria-hidden="true" />
        <button
          className="proto-picker-item proto-picker-replay"
          aria-label="Replay animation (R)"
          onClick={() => setReplay(replay + 1)}
        >
          ↻
        </button>
      </nav>
    </>
  )
}

createRoot(document.getElementById("root")!).render(
  <LucideProvider size={16} strokeWidth={1.5}>
    <TooltipProvider>
      <App />
    </TooltipProvider>
  </LucideProvider>,
)
