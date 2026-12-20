import { act, render, renderHook, screen } from "@testing-library/react"
import {
  isNotebookPinned,
  togglePinnedNotebook,
  usePinnedNotebookIds,
} from "@/notebooks/pinned-notebooks"

const KEY = "bita-pinned-notebooks:v1"

beforeEach(() => localStorage.clear())

test("fija y desfija notebooks sincronizando consumidores", () => {
  function Consumer({ id }: { id: string }) {
    const ids = usePinnedNotebookIds()
    return <span>{`${id}:${ids.join(",")}`}</span>
  }
  render(
    <>
      <Consumer id="a" />
      <Consumer id="b" />
    </>,
  )

  expect(screen.getByText("a:")).toBeInTheDocument()
  expect(isNotebookPinned("n1")).toBe(false)

  act(() => togglePinnedNotebook("n1"))
  expect(screen.getByText("a:n1")).toBeInTheDocument()
  expect(screen.getByText("b:n1")).toBeInTheDocument()
  expect(isNotebookPinned("n1")).toBe(true)

  act(() => togglePinnedNotebook("n1"))
  expect(screen.getByText("a:")).toBeInTheDocument()
  expect(screen.getByText("b:")).toBeInTheDocument()
  expect(isNotebookPinned("n1")).toBe(false)
})

test("lee la clave legacy bita-pinned-courses (ADR 0014) y migra al escribir", () => {
  localStorage.setItem("bita-pinned-courses", JSON.stringify(["old-1"]))

  const { result } = renderHook(() => usePinnedNotebookIds())
  expect(result.current).toEqual(["old-1"])
  expect(isNotebookPinned("old-1")).toBe(true)

  act(() => togglePinnedNotebook("new-2"))
  expect(result.current).toEqual(["old-1", "new-2"])
  expect(JSON.parse(localStorage.getItem(KEY) ?? "[]")).toEqual(["old-1", "new-2"])

  // Desfijar todos persiste [] en la clave v1 y no resucita la clave legacy.
  act(() => togglePinnedNotebook("old-1"))
  act(() => togglePinnedNotebook("new-2"))
  expect(result.current).toEqual([])
  expect(localStorage.getItem(KEY)).toBe("[]")
})

test("lee la clave legacy bita-pinned-notebooks si v1 no existe", () => {
  localStorage.setItem("bita-pinned-notebooks", JSON.stringify(["mid-1"]))

  const { result } = renderHook(() => usePinnedNotebookIds())
  expect(result.current).toEqual(["mid-1"])
})

test("limpiar localStorage reinicia los pines sin caché obsoleta", () => {
  act(() => togglePinnedNotebook("n1"))
  expect(isNotebookPinned("n1")).toBe(true)

  localStorage.clear()
  const { result } = renderHook(() => usePinnedNotebookIds())
  expect(result.current).toEqual([])
  expect(isNotebookPinned("n1")).toBe(false)
})

test("sincroniza cambios provenientes de otra pestaña vía evento storage", () => {
  const { result } = renderHook(() => usePinnedNotebookIds())
  expect(result.current).toEqual([])

  act(() => {
    localStorage.setItem(KEY, JSON.stringify(["tab-2"]))
    window.dispatchEvent(new StorageEvent("storage", { key: KEY }))
  })

  expect(result.current).toEqual(["tab-2"])
})

test("ignora JSON corrupto en storage sin fallar", () => {
  localStorage.setItem(KEY, "{not-json")
  const { result } = renderHook(() => usePinnedNotebookIds())
  expect(result.current).toEqual([])
})
