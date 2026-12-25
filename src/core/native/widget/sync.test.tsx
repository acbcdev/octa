import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, render, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { SNAPSHOT_KEY } from "@/core/lib/snapshot"
import type { Snapshot } from "@/core/store/types"

const isNativeMock = vi.fn(() => false)
const setWidgetSummaryMock = vi.fn().mockResolvedValue(undefined)
const consumePendingWidgetRouteMock = vi.fn().mockResolvedValue(null)
const collectWidgetIconKeysMock = vi.fn<() => string[]>(() => [])
const resolveWidgetIconsMock = vi.fn().mockResolvedValue({ "lucide:Book": "book-png" })

vi.mock("@/core/native/platform", () => ({
  isNative: () => isNativeMock(),
}))

vi.mock("./bridge", () => ({
  setWidgetSummary: (...args: unknown[]) => setWidgetSummaryMock(...args),
  consumePendingWidgetRoute: () => consumePendingWidgetRouteMock(),
}))

vi.mock("./icons", () => ({
  collectWidgetIconKeys: () => collectWidgetIconKeysMock(),
  resolveWidgetIcons: (...args: unknown[]) => resolveWidgetIconsMock(...args),
}))

vi.mock("./summary", () => ({
  buildWidgetSummary: (snap: Snapshot) => ({
    day: "2026-12-24",
    updatedAt: "2026-12-24T12:00:00.000Z",
    habits: { met: snap.habits.length, total: snap.habits.length, items: [] },
    stats: {
      days: [],
      fullDays: 0,
      totalDays: 14,
      avgPct: 0,
      todayPct: 0,
      todayMet: 0,
      todayTotal: 0,
    },
    review: { today: 0, goal: 3, streak: 0, met: false, pct: 0 },
    notebooks: [],
  }),
}))

function emptySnapshot(habitCount = 0): Snapshot {
  return {
    habits: Array.from({ length: habitCount }, (_, i) => ({ id: `h-${i}` })),
  } as unknown as Snapshot
}

function renderSync(qc: QueryClient) {
  return import("./sync").then(({ WidgetSync }) =>
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <WidgetSync />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  )
}

describe("WidgetSync", () => {
  beforeEach(() => {
    vi.resetModules()
    isNativeMock.mockReset()
    setWidgetSummaryMock.mockClear()
    consumePendingWidgetRouteMock.mockClear()
    resolveWidgetIconsMock.mockClear()
  })

  it("en web no rasteriza íconos ni llama a setWidgetSummary", async () => {
    isNativeMock.mockReturnValue(false)
    const qc = new QueryClient()
    qc.setQueryData(SNAPSHOT_KEY, emptySnapshot(1))

    await renderSync(qc)
    await act(async () => {
      await Promise.resolve()
    })

    expect(resolveWidgetIconsMock).not.toHaveBeenCalled()
    expect(setWidgetSummaryMock).not.toHaveBeenCalled()
  })

  it("en nativo resuelve los íconos y los envía junto al resumen", async () => {
    isNativeMock.mockReturnValue(true)
    const qc = new QueryClient()
    qc.setQueryData(SNAPSHOT_KEY, emptySnapshot(1))

    await renderSync(qc)

    await waitFor(() => {
      expect(resolveWidgetIconsMock).toHaveBeenCalledTimes(1)
      expect(setWidgetSummaryMock).toHaveBeenCalledWith(
        expect.objectContaining({ habits: { met: 1, total: 1, items: [] } }),
        { "lucide:Book": "book-png" },
      )
    })
  })

  it("con íconos sin rasterizar manda los números ya, sin esperarlos", async () => {
    isNativeMock.mockReturnValue(true)
    collectWidgetIconKeysMock.mockReturnValueOnce(["https://slow.example/icon.png"])
    resolveWidgetIconsMock.mockImplementationOnce(() => new Promise(() => {}))
    const qc = new QueryClient()
    qc.setQueryData(SNAPSHOT_KEY, emptySnapshot(1))

    await renderSync(qc)

    expect(setWidgetSummaryMock).toHaveBeenCalledTimes(1)
    expect(setWidgetSummaryMock).toHaveBeenCalledWith(
      expect.objectContaining({ habits: { met: 1, total: 1, items: [] } }),
    )
  })

  it("si un snapshot nuevo reemplaza a uno anterior en vuelo, descarta el envío viejo", async () => {
    isNativeMock.mockReturnValue(true)
    let resolveFirst!: (value: Record<string, string>) => void
    let resolveSecond!: (value: Record<string, string>) => void
    resolveWidgetIconsMock
      .mockImplementationOnce(
        () =>
          new Promise<Record<string, string>>((r) => {
            resolveFirst = r
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Record<string, string>>((r) => {
            resolveSecond = r
          }),
      )

    const qc = new QueryClient()
    qc.setQueryData(SNAPSHOT_KEY, emptySnapshot(1))
    await renderSync(qc)

    act(() => {
      qc.setQueryData(SNAPSHOT_KEY, emptySnapshot(2))
    })

    await act(async () => {
      resolveSecond({ "lucide:Flame": "flame-png" })
      await Promise.resolve()
    })
    await act(async () => {
      resolveFirst({ "lucide:Book": "book-png" })
      await Promise.resolve()
    })

    expect(setWidgetSummaryMock).toHaveBeenCalledTimes(1)
    expect(setWidgetSummaryMock).toHaveBeenCalledWith(
      expect.objectContaining({ habits: { met: 2, total: 2, items: [] } }),
      { "lucide:Flame": "flame-png" },
    )
  })
})
