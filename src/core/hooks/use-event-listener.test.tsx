import { fireEvent, renderHook } from "@testing-library/react"
import { createRef } from "react"
import { useEventListener } from "@/core/hooks/use-event-listener"

test("escucha en window, document, elemento y ref", () => {
  const el = document.createElement("div")
  document.body.append(el)
  const ref = { current: el }
  const onWindow = vi.fn()
  const onDocument = vi.fn()
  const onElement = vi.fn()
  const onRef = vi.fn()
  renderHook(() => {
    useEventListener(window, "click", onWindow)
    useEventListener(document, "click", onDocument)
    useEventListener(el, "click", onElement)
    useEventListener(ref, "click", onRef)
  })
  fireEvent.click(el)
  for (const fn of [onWindow, onDocument, onElement, onRef]) expect(fn).toHaveBeenCalledTimes(1)
  el.remove()
})

test("target null o ref vacío: no escucha ni revienta", () => {
  const fn = vi.fn()
  renderHook(() => {
    useEventListener<HTMLElement, "click">(null, "click", fn)
    useEventListener(createRef<HTMLDivElement>(), "click", fn)
  })
  fireEvent.click(document.body)
  expect(fn).not.toHaveBeenCalled()
})

test("deja de escuchar al desmontar o con enabled=false", () => {
  const fn = vi.fn()
  const { unmount } = renderHook(() => useEventListener(window, "click", fn))
  fireEvent.click(document.body)
  unmount()
  fireEvent.click(document.body)
  const off = renderHook(() => useEventListener(window, "click", fn, { enabled: false }))
  fireEvent.click(document.body)
  off.unmount()
  expect(fn).toHaveBeenCalledTimes(1)
})

test("enabled alterna la suscripción entre renders", () => {
  const fn = vi.fn()
  const { rerender } = renderHook(
    ({ enabled }) => useEventListener(window, "click", fn, { enabled }),
    { initialProps: { enabled: false } },
  )
  fireEvent.click(document.body)
  rerender({ enabled: true })
  fireEvent.click(document.body)
  rerender({ enabled: false })
  fireEvent.click(document.body)
  expect(fn).toHaveBeenCalledTimes(1)
})

test("el handler ve el render actual sin resuscribir", () => {
  const el = document.createElement("div")
  const add = vi.spyOn(el, "addEventListener")
  const seen: number[] = []
  const { rerender } = renderHook(({ n }) => useEventListener(el, "click", () => seen.push(n)), {
    initialProps: { n: 1 },
  })
  rerender({ n: 2 })
  fireEvent.click(el)
  expect(seen).toEqual([2])
  expect(add).toHaveBeenCalledTimes(1)
})

test("capture corre antes que el target; sin capture, después", () => {
  const order: string[] = []
  const el = document.createElement("button")
  document.body.append(el)
  el.addEventListener("click", () => order.push("target"))
  renderHook(() => {
    useEventListener(window, "click", () => order.push("capture"), { capture: true })
    useEventListener(window, "click", () => order.push("bubble"))
  })
  fireEvent.click(el)
  expect(order).toEqual(["capture", "target", "bubble"])
  el.remove()
})

test("passive: false permite preventDefault en wheel", () => {
  const el = document.createElement("div")
  renderHook(() => useEventListener(el, "wheel", (e) => e.preventDefault(), { passive: false }))
  expect(fireEvent.wheel(el)).toBe(false)
})

test("tipos: el handler recibe el evento del mapa del target", () => {
  const el = document.createElement("div")
  renderHook(() => {
    useEventListener(window, "keydown", (e) => void e.key)
    useEventListener(document, "paste", (e) => void e.clipboardData)
    useEventListener(el, "wheel", (e) => void e.deltaY)
    useEventListener(window.visualViewport, "resize", (e) => void e.type)
    // @ts-expect-error "paste" no existe en VisualViewport
    useEventListener(window.visualViewport, "paste", () => {})
    // @ts-expect-error "fullscreenchange" no existe en Window
    useEventListener(window, "fullscreenchange", () => {})
    // @ts-expect-error el handler de keydown no recibe un MouseEvent
    useEventListener(window, "keydown", (e: MouseEvent) => void e.button)
  })
})
