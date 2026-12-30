import { act, renderHook } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { useNoteDraft, useRestoreNoteVersion } from "@/notes/notes.api"
import { store } from "@/core/store"
import { note } from "@/test/harness"

vi.mock("@/core/store", () => ({
  store: {
    note: vi.fn(),
    save: vi.fn(async () => ({})),
    snapshot: vi.fn(async () => ({})),
    restoreNoteVersion: vi.fn(async () => {}),
  },
}))

const notes = { n1: note({ id: "n1", title: "Uno" }), n2: note({ id: "n2", title: "Dos" }) }
const doc = { type: "doc", content: [{ type: "paragraph" }] } as never

function setup(initial: { id: string; open?: boolean }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  )
  return renderHook(({ id, open }) => useNoteDraft(id, open), {
    wrapper,
    initialProps: { open: true, ...initial },
  })
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.mocked(store.save).mockClear()
  vi.mocked(store.note).mockImplementation(async (id) => notes[id as "n1"])
})
afterEach(() => vi.useRealTimers())

const flushQueries = () => act(() => vi.advanceTimersByTimeAsync(10))

test("autosave debounced: guarda 800ms después de escribir", async () => {
  const { result } = setup({ id: "n1" })
  await flushQueries()
  act(() => result.current.onDocChange(doc))
  expect(store.save).not.toHaveBeenCalled()
  await act(() => vi.advanceTimersByTimeAsync(800))
  expect(store.save).toHaveBeenCalledWith("notes", { id: "n1", title: "Uno", content: doc })
})

test("cambiar de id con tipeo pendiente guarda la nota SALIENTE y no duplica", async () => {
  const { result, rerender } = setup({ id: "n1" })
  await flushQueries()
  act(() => {
    result.current.onTitleChange("Uno editado")
    result.current.onDocChange(doc)
  })
  rerender({ id: "n2", open: true })
  await flushQueries()
  expect(store.save).toHaveBeenCalledWith("notes", {
    id: "n1",
    title: "Uno editado",
    content: doc,
  })
  await flushQueries()
  await act(() => vi.advanceTimersByTimeAsync(800))
  expect(store.save).toHaveBeenCalledTimes(1)
})

test("open true→false guarda lo pendiente", async () => {
  const { result, rerender } = setup({ id: "n1" })
  await flushQueries()
  act(() => result.current.onDocChange(doc))
  rerender({ id: "n1", open: false })
  await flushQueries()
  expect(store.save).toHaveBeenCalledWith("notes", { id: "n1", title: "Uno", content: doc })
})

test("flush sin nada pendiente no guarda", async () => {
  const { result } = setup({ id: "n1" })
  await flushQueries()
  act(() => result.current.flush())
  expect(store.save).not.toHaveBeenCalled()
})

function setupRestore() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  )
  return renderHook(() => ({ draft: useNoteDraft("n1"), restore: useRestoreNoteVersion("n1") }), {
    wrapper,
  })
}

test("restaurar guarda primero lo pendiente, y el borrador muestra lo restaurado sin pisarlo", async () => {
  const calls: string[] = []
  let server = notes.n1
  vi.mocked(store.note).mockImplementation(async () => server)
  // El guardado tarda: restaurar tiene que esperarlo, no sólo dispararlo.
  vi.mocked(store.save).mockImplementation(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50))
    calls.push("save")
    return {} as never
  })
  vi.mocked(store.restoreNoteVersion).mockImplementation(async () => {
    calls.push("restore")
    server = { ...notes.n1, title: "Restaurada" }
  })
  const { result } = setupRestore()
  await flushQueries()
  act(() => result.current.draft.onDocChange(doc))

  act(() => result.current.restore.mutate("v1"))
  await act(() => vi.advanceTimersByTimeAsync(100))

  expect(calls).toEqual(["save", "restore"])
  expect(result.current.draft.title).toBe("Restaurada")
  expect(result.current.draft.rev).toBe(1)
  await act(() => vi.advanceTimersByTimeAsync(800))
  expect(calls).toEqual(["save", "restore"])
})

test("restaurar espera un autosave que ya estaba en vuelo", async () => {
  const calls: string[] = []
  vi.mocked(store.save).mockImplementation(async () => {
    await new Promise((resolve) => setTimeout(resolve, 500))
    calls.push("save")
    return {} as never
  })
  vi.mocked(store.restoreNoteVersion).mockImplementation(async () => {
    calls.push("restore")
  })
  const { result } = setupRestore()
  await flushQueries()
  act(() => result.current.draft.onDocChange(doc))
  await act(() => vi.advanceTimersByTimeAsync(800))

  act(() => result.current.restore.mutate("v1"))
  await act(() => vi.advanceTimersByTimeAsync(600))
  expect(calls).toEqual(["save", "restore"])
})

test("si no se puede guardar lo pendiente, no restaura", async () => {
  vi.mocked(store.save).mockRejectedValueOnce(new Error("sin red"))
  vi.mocked(store.restoreNoteVersion).mockClear()
  const { result } = setupRestore()
  await flushQueries()
  act(() => result.current.draft.onDocChange(doc))

  act(() => result.current.restore.mutate("v1"))
  await flushQueries()
  expect(result.current.restore.isError).toBe(true)
  expect(store.restoreNoteVersion).not.toHaveBeenCalled()
})
