import { renderHook } from "@testing-library/react"
import { fireEvent } from "@testing-library/react"
import { useKey } from "@/core/hooks/use-key"

test("capture corre antes que los listeners del target; sin capture, después", () => {
  const order: string[] = []
  const el = document.createElement("input")
  document.body.append(el)
  el.addEventListener("keydown", () => order.push("target"))
  renderHook(() => useKey(() => order.push("capture"), { capture: true }))
  renderHook(() => useKey(() => order.push("bubble")))
  fireEvent.keyDown(el, { key: "Escape" })
  expect(order).toEqual(["capture", "target", "bubble"])
  el.remove()
})

test("deja de escuchar al desmontar o con enabled=false", () => {
  const fn = vi.fn()
  const { unmount } = renderHook(() => useKey(fn))
  fireEvent.keyDown(document.body, { key: "a" })
  unmount()
  fireEvent.keyDown(document.body, { key: "a" })
  const off = renderHook(() => useKey(fn, { enabled: false }))
  fireEvent.keyDown(document.body, { key: "a" })
  off.unmount()
  expect(fn).toHaveBeenCalledTimes(1)
})

test("el handler ve el render actual sin resuscribir", () => {
  const seen: number[] = []
  const { rerender } = renderHook(({ n }) => useKey(() => seen.push(n)), {
    initialProps: { n: 1 },
  })
  rerender({ n: 2 })
  fireEvent.keyDown(document.body, { key: "a" })
  expect(seen).toEqual([2])
})

test("target document", () => {
  const fn = vi.fn()
  renderHook(() => useKey(fn, { target: document }))
  fireEvent.keyDown(document.body, { key: "a" })
  expect(fn).toHaveBeenCalledTimes(1)
})
