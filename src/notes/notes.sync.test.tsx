import { act, cleanup, renderHook } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import * as fc from "fast-check"
import type { ReactNode } from "react"
import { notifyExternalWrite } from "@/core/lib/snapshot"
import { store } from "@/core/store"
import type { Note, TiptapDoc } from "@/core/types/database"
import { useNoteDraft, useRenameNote } from "@/notes/notes.api"
import { note } from "@/test/harness"
import { slowNetwork } from "@/test/slow-network"

// `NothingLost` and `ScreenIsNewest` of docs/tla/NoteDraft.tla, checked on the real hooks.
const doc = (words: string[]) => ({ type: "doc", content: words }) as TiptapDoc
const words = (d: TiptapDoc) => (d.content ?? []) as string[]

const ACTIONS = [
  "type",
  "wait",
  "rename",
  "leave",
  "forget",
  "open",
  "agent",
  "land",
  "answer",
  "fail",
]
const step = fc.record({ do: fc.constantFrom(...ACTIONS), n: fc.nat(5) })

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

let run = 0

async function play(steps: { do: string; n: number }[]) {
  const net = slowNetwork()
  const id = `a${++run}` // the unsaved texts live in the module: a fresh id per run
  const rows = new Map<string, Note>(
    [id, "other"].map((i) => [i, note({ id: i, title: "t0", content: doc([]) })]),
  )
  vi.spyOn(store, "note").mockImplementation((i) => net.request(() => ({ ...rows.get(i)! })))
  vi.spyOn(store, "snapshot").mockImplementation(
    async () => ({ notes: [], habitLog: [], habits: [], notebooks: [] }) as never,
  )
  vi.spyOn(store, "save").mockImplementation(((_: string, row: Partial<Note>) => {
    const sent = { ...row }
    return net.request(() => void rows.set(sent.id!, { ...rows.get(sent.id!)!, ...sent }))
  }) as never)

  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  for (const [i, row] of rows) qc.setQueryData(["note", i], row)
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  )
  const { result, rerender } = renderHook(
    (props) => ({ draft: useNoteDraft(props.id), rename: useRenameNote() }),
    { wrapper, initialProps: { id } },
  )
  const tick = (ms = 1) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
  await tick()

  let open = true
  const ready = () => open && !!result.current.draft.note
  let renames = 0
  let typed: string[] = []
  let title = "t0"
  const actions: Record<string, (n: number) => unknown> = {
    type: () => {
      if (!ready()) return
      const next = [...words(result.current.draft.getDoc()), `w${typed.length}`]
      typed = [...typed, `w${typed.length}`]
      act(() => result.current.draft.onDocChange(doc(next)))
    },
    wait: () => tick(900),
    // One rename at a time: the index closes its input on blur.
    rename: () => {
      if (result.current.rename.isPending) return
      title = `t${++renames}`
      act(() => result.current.rename.mutate({ id, title }))
    },
    leave: () => rerender({ id: "other" }),
    open: () => rerender({ id }),
    forget: () => !open && qc.removeQueries({ queryKey: ["note", id], type: "inactive" }),
    agent: () => act(() => notifyExternalWrite([])),
    land: net.land,
    answer: net.answer,
    // A rename that fails is reported and undone, so only saves and reads may fail here.
    fail: (n) => !result.current.rename.isPending && net.fail(n),
  }
  for (const { do: what, n } of steps) {
    await actions[what](n)
    if (what === "leave") open = false
    if (what === "open") open = true
    await tick()
    if (ready()) expect(words(result.current.draft.getDoc())).toEqual(typed)
  }
  for (let i = 0; i < 20; i++) {
    net.finish()
    await tick(16_000)
    if (net.idle() && !qc.isMutating()) break
  }
  const saved = rows.get(id)!
  cleanup()
  qc.clear()
  expect({ words: words(saved.content), title: saved.title }).toEqual({ words: typed, title })
}

test("nothing written is lost, in any order of events", async () => {
  await fc.assert(fc.asyncProperty(fc.array(step, { maxLength: 20, size: "max" }), play), {
    numRuns: 150,
  })
}, 30_000)
