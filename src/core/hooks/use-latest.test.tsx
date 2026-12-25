import { renderHook } from "@testing-library/react"
import { useLatest } from "@/core/hooks/use-latest"

test("tras un rerender el ref devuelve el valor nuevo", () => {
  const { result, rerender } = renderHook(({ v }) => useLatest(v), { initialProps: { v: 1 } })
  expect(result.current.current).toBe(1)
  rerender({ v: 2 })
  expect(result.current.current).toBe(2)
})

test("un timer agendado antes del rerender lee el valor nuevo", () => {
  vi.useFakeTimers()
  const seen: number[] = []
  const { result, rerender } = renderHook(({ v }) => useLatest(v), { initialProps: { v: 1 } })
  const ref = result.current
  setTimeout(() => seen.push(ref.current), 100)
  rerender({ v: 2 })
  vi.advanceTimersByTime(100)
  vi.useRealTimers()
  expect(seen).toEqual([2])
})
