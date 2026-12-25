import { act, renderHook } from "@testing-library/react"
import { useDebounced } from "@/core/hooks/use-debounced"

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

test("devuelve el valor inicial al montar, sin lag", () => {
  const { result } = renderHook(() => useDebounced("a", 300))
  expect(result.current).toBe("a")
})

test("con cambios rápidos mantiene el viejo hasta ms sin cambios y luego da el último", () => {
  const { result, rerender } = renderHook(({ v }) => useDebounced(v, 300), {
    initialProps: { v: 1 },
  })
  rerender({ v: 2 })
  act(() => vi.advanceTimersByTime(200))
  rerender({ v: 3 })
  act(() => vi.advanceTimersByTime(200))
  expect(result.current).toBe(1)
  act(() => vi.advanceTimersByTime(100))
  expect(result.current).toBe(3)
})

test("al desmontar no queda ningún timer", () => {
  const { rerender, unmount } = renderHook(({ v }) => useDebounced(v, 300), {
    initialProps: { v: 1 },
  })
  rerender({ v: 2 })
  expect(vi.getTimerCount()).toBe(1)
  unmount()
  expect(vi.getTimerCount()).toBe(0)
})
