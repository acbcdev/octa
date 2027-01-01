import { act, cleanup, renderHook } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import * as fc from "fast-check"
import type { ReactNode } from "react"
import { SNAPSHOT_KEY, useSnapshot } from "@/core/lib/snapshot"
import { store } from "@/core/store"
import type { HabitDayInput, Snapshot } from "@/core/store/types"
import { useSetDay } from "@/habits/habits.api"
import { habit, habitLogRow } from "@/test/harness"
import { slowNetwork } from "@/test/slow-network"

// `NoLostTap` of docs/tla/HabitTaps.tla, checked on the real hooks.
const h = habit({ id: "h1", metric: "count", target: 9 })
const DAY = "2027-01-01"

const turn = fc.nat(5)
const step = fc.oneof(
  { weight: 3, arbitrary: fc.record({ do: fc.constant("tap" as const), n: turn }) },
  fc.record({ do: fc.constantFrom("land", "answer", "fail", "focus"), n: turn }),
)

afterEach(() => vi.restoreAllMocks())

async function play(steps: { do: string; n: number }[]) {
  const net = slowNetwork()
  let amount = 0
  let failed = 0
  const empty = { notebooks: [], notes: [], reads: [], assets: [], operations: [], saved: [] }
  const read = (): Snapshot => ({
    ...empty,
    habits: [h],
    habitLog: [habitLogRow({ habit_id: "h1", day: DAY, amount, target: 9 })],
  })
  vi.spyOn(store, "snapshot").mockImplementation(() => net.request(read))
  vi.spyOn(store, "save").mockImplementation(((_: string, row: HabitDayInput) =>
    net.request(() => void (amount = row.amount))) as never)

  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  qc.setQueryData(SNAPSHOT_KEY, read())
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  )
  const { result } = renderHook(
    () => {
      useSnapshot((s) => s.habitLog)
      return useSetDay()
    },
    { wrapper },
  )
  const tick = () => act(() => new Promise<void>((r) => setTimeout(r, 0)))
  const input = { habit: h, day: DAY, delta: 1 }
  let taps = 0
  for (const { do: what, n } of steps) {
    if (what === "tap") {
      taps++
      act(() => result.current.mutate({ ...input }, { onError: () => {} }))
    } else if (what === "focus") void qc.refetchQueries({ queryKey: SNAPSHOT_KEY })
    else net[what as "land" | "answer" | "fail"](n)
    await tick()
  }
  for (let i = 0; i < 60 && (!net.idle() || qc.isMutating()); i++) {
    net.finish()
    await tick()
  }
  failed = qc
    .getMutationCache()
    .getAll()
    .filter((m) => m.state.status === "error").length
  const shown = qc.getQueryData<Snapshot>(SNAPSHOT_KEY)!.habitLog[0].amount
  cleanup()
  qc.clear()
  return { amount, shown, expected: taps - failed }
}

test("every tap not reported as failed reaches the server, in any order of events", async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(step, { maxLength: 14, size: "max" }), async (steps) => {
      const { amount, shown, expected } = await play(steps)
      expect({ amount, shown }).toEqual({ amount: expected, shown: expected })
    }),
    { numRuns: 80 },
  )
}, 30_000)
