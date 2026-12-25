import { act, render, renderHook, screen } from "@testing-library/react"
import { useLocalStorage, type Codec } from "@/core/hooks/use-stored"

const flag: Codec<boolean> = {
  parse: (raw) => raw === "1",
  serialize: (v) => (v ? "1" : "0"),
}

beforeEach(() => localStorage.clear())

test("persiste y lee lo guardado con la misma clave", () => {
  localStorage.setItem("k", "1")
  const { result } = renderHook(() => useLocalStorage("k", flag))
  expect(result.current[0]).toBe(true)
  act(() => result.current[1](false))
  expect(localStorage.getItem("k")).toBe("0")
  expect(result.current[0]).toBe(false)
})

test("el updater recibe el valor actual", () => {
  const { result } = renderHook(() => useLocalStorage("k", flag))
  act(() => result.current[1]((v) => !v))
  expect(result.current[0]).toBe(true)
})

test("dos consumidores de la misma clave se sincronizan", () => {
  function Consumer({ id }: { id: string }) {
    const [v, set] = useLocalStorage("k", flag)
    return <button onClick={() => set(!v)}>{`${id}:${v}`}</button>
  }
  render(
    <>
      <Consumer id="a" />
      <Consumer id="b" />
    </>,
  )
  act(() => screen.getByText("a:false").click())
  expect(screen.getByText("a:true")).toBeInTheDocument()
  expect(screen.getByText("b:true")).toBeInTheDocument()
})

test("el setter conserva identidad entre renders", () => {
  const { result, rerender } = renderHook(() => useLocalStorage("k", flag))
  const first = result.current[1]
  rerender()
  expect(result.current[1]).toBe(first)
})
