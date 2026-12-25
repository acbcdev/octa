import { renderHook } from "@testing-library/react"
import { useDebouncedCallback } from "@/core/hooks/use-debounced-callback"

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

test("N llamadas rápidas → una sola con los últimos args, tras ms", () => {
  const fn = vi.fn()
  const { result } = renderHook(() => useDebouncedCallback(fn, 300))
  result.current("a")
  vi.advanceTimersByTime(200)
  result.current("b")
  vi.advanceTimersByTime(200)
  result.current("c")
  expect(fn).not.toHaveBeenCalled()
  vi.advanceTimersByTime(300)
  expect(fn).toHaveBeenCalledTimes(1)
  expect(fn).toHaveBeenCalledWith("c")
})

test("flush corre lo pendiente al instante y no repite; sin pendiente es no-op", () => {
  const fn = vi.fn()
  const { result } = renderHook(() => useDebouncedCallback(fn, 300))
  result.current.flush()
  expect(fn).not.toHaveBeenCalled()
  result.current("x", 1)
  result.current.flush()
  expect(fn).toHaveBeenCalledTimes(1)
  expect(fn).toHaveBeenCalledWith("x", 1)
  vi.advanceTimersByTime(1000)
  result.current.flush()
  expect(fn).toHaveBeenCalledTimes(1)
})

test("cancel descarta lo pendiente", () => {
  const fn = vi.fn()
  const { result } = renderHook(() => useDebouncedCallback(fn, 300))
  result.current("x")
  result.current.cancel()
  vi.advanceTimersByTime(1000)
  result.current.flush()
  expect(fn).not.toHaveBeenCalled()
})

test("desmontar cancela por defecto y flushea con flushOnUnmount", () => {
  const cancelled = vi.fn()
  const a = renderHook(() => useDebouncedCallback(cancelled, 300))
  a.result.current("x")
  a.unmount()
  vi.advanceTimersByTime(1000)
  expect(cancelled).not.toHaveBeenCalled()

  const flushed = vi.fn()
  const b = renderHook(() => useDebouncedCallback(flushed, 300, { flushOnUnmount: true }))
  b.result.current("y")
  b.unmount()
  expect(flushed).toHaveBeenCalledTimes(1)
  expect(flushed).toHaveBeenCalledWith("y")
  vi.advanceTimersByTime(1000)
  expect(flushed).toHaveBeenCalledTimes(1)
})

test("tras un rerender con otro fn corre el último; la identidad es estable", () => {
  const first = vi.fn()
  const second = vi.fn()
  const { result, rerender } = renderHook(({ fn }) => useDebouncedCallback(fn, 300), {
    initialProps: { fn: first },
  })
  const initial = result.current
  result.current("x")
  rerender({ fn: second })
  expect(result.current).toBe(initial)
  vi.advanceTimersByTime(300)
  expect(first).not.toHaveBeenCalled()
  expect(second).toHaveBeenCalledWith("x")
})
