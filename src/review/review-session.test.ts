import type { ReactNode } from "react"
import { createElement } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, test, vi } from "vitest"
import { store as appStore } from "@/core/store"
import type { Snapshot } from "@/core/store/types"
import type { TiptapDoc } from "@/core/types/database"
import { notebook, note, readRow, seedSnapshot } from "@/test/harness"
import { useReviewSession } from "./review-session"

vi.mock("@/core/store", async () => {
  const { localStore } = await import("@/core/store/local-store")
  return { store: localStore() }
})

function doc(text: string): TiptapDoc {
  return {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  } as unknown as TiptapDoc
}

function makeNote(id: string, seq: number, over: Record<string, unknown> = {}) {
  return note({
    id,
    title: `Nota ${id}`,
    notebook_id: "c1",
    position: 0,
    kind: "note",
    content: doc(`Cuerpo ${id}`),
    created_at: `2026-01-01T00:00:0${seq}Z`,
    ...over,
  })
}

function baseSeed(over: Partial<Snapshot> = {}): Partial<Snapshot> {
  return {
    notebooks: [
      notebook({ id: "c1", name: "Notebook", status: "active", created_at: "2026-01-01" }),
    ],
    notes: [] as unknown as Snapshot["notes"],
    reads: [],
    habits: [],
    habitLog: [],
    ...over,
  }
}

function renderSession(seed: Partial<Snapshot> = {}) {
  localStorage.clear()
  seedSnapshot(baseSeed(seed))
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children)
  const hook = renderHook(() => useReviewSession(), { wrapper })
  return { ...hook, qc }
}

function gateNote(gatedId: string) {
  let release!: () => void
  const gate = new Promise<void>((r) => (release = r))
  const real = appStore.note.bind(appStore)
  const spy = vi.spyOn(appStore, "note").mockImplementation(async (id) => {
    if (id === gatedId) await gate
    return real(id)
  })
  return { spy, release: () => act(() => release()) }
}

afterEach(() => vi.restoreAllMocks())

describe("useReviewSession", () => {
  test("expone isLoading mientras carga el snapshot y luego resuelve la cola", async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const real = appStore.snapshot.bind(appStore)
    vi.spyOn(appStore, "snapshot").mockImplementation(async () => {
      await gate
      return real()
    })

    const { result } = renderSession({
      notes: [makeNote("n1", 1)] as unknown as Snapshot["notes"],
    })
    expect(result.current.isLoading).toBe(true)

    act(() => release())
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    await waitFor(() => expect(result.current.item?.id).toBe("n1"))
  })

  test("next/prev clampean 0..length", async () => {
    const { result } = renderSession({
      notes: [
        makeNote("n1", 1),
        makeNote("n2", 2),
        makeNote("n3", 3),
      ] as unknown as Snapshot["notes"],
    })
    await waitFor(() => expect(result.current.length).toBe(3))

    expect(result.current.index).toBe(0)
    act(() => result.current.prev())
    expect(result.current.index).toBe(0)
    act(() => result.current.next())
    act(() => result.current.next())
    act(() => result.current.next())
    expect(result.current.index).toBe(3)
    expect(result.current.done).toBe(true)
    expect(result.current.item).toBeNull()
    expect(result.current.position).toBe("")
    act(() => result.current.next())
    expect(result.current.index).toBe(3)
    act(() => result.current.prev())
    expect(result.current.index).toBe(2)
    expect(result.current.done).toBe(false)
    expect(result.current.item?.id).toBe("n3")
  })

  test("cola > 3 sin corte: next recorre todas y done recién al final", async () => {
    const { result } = renderSession({
      notes: ["a", "b", "c", "d", "e"].map((id, i) =>
        makeNote(id, i + 1),
      ) as unknown as Snapshot["notes"],
    })
    await waitFor(() => expect(result.current.length).toBe(5))

    const ids: string[] = []
    while (!result.current.done) {
      ids.push(result.current.item!.id)
      act(() => result.current.next())
    }
    expect(ids).toEqual(["a", "b", "c", "d", "e"])
    expect(result.current.length).toBe(5)
  })

  test("marcar leído persiste en localStore, es idempotente y no reordena la cola congelada", async () => {
    const { result } = renderSession({
      notes: [makeNote("a", 1), makeNote("b", 2), makeNote("c", 3)] as unknown as Snapshot["notes"],
    })
    await waitFor(() => expect(result.current.item?.id).toBe("a"))

    expect(result.current.marked).toBe(false)
    act(() => result.current.mark())
    expect(result.current.marked).toBe(true)
    act(() => result.current.mark()) // idempotente

    await waitFor(async () => {
      expect((await appStore.snapshot()).reads).toHaveLength(1)
    })

    // Cola congelada: aunque 'a' ya fue leída y derived la mueva al final, el orden no cambia.
    expect(result.current.item?.id).toBe("a")
    act(() => result.current.next())
    expect(result.current.item?.id).toBe("b")
    expect(result.current.marked).toBe(false)
    act(() => result.current.prev())
    expect(result.current.item?.id).toBe("a")
    expect(result.current.marked).toBe(true)
    act(() => result.current.mark())
    expect((await appStore.snapshot()).reads).toHaveLength(1)

    act(() => result.current.next())
    act(() => result.current.next())
    expect(result.current.item?.id).toBe("c")
  })

  test("si fallan dos marcas en vuelo, las dos notas vuelven a por leer", async () => {
    const fail: (() => void)[] = []
    vi.spyOn(appStore, "save").mockImplementation(
      () => new Promise((_, reject) => fail.push(() => reject(new Error("sin red")))),
    )
    const { result } = renderSession({
      notes: [makeNote("a", 1), makeNote("b", 2)] as unknown as Snapshot["notes"],
    })
    await waitFor(() => expect(result.current.item?.id).toBe("a"))

    act(() => result.current.mark())
    act(() => result.current.next())
    act(() => result.current.mark())
    await waitFor(() => expect(fail).toHaveLength(2))
    act(() => fail.forEach((reject) => reject()))

    await waitFor(() => expect(result.current.marked).toBe(false))
    act(() => result.current.prev())
    expect(result.current.marked).toBe(false)
  })

  test("mark sin item es no-op", async () => {
    const { result } = renderSession({ notes: [] as unknown as Snapshot["notes"] })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    act(() => result.current.mark())
    expect((await appStore.snapshot()).reads).toHaveLength(0)

    const { result: r2 } = renderSession({
      notes: [makeNote("n1", 1)] as unknown as Snapshot["notes"],
    })
    await waitFor(() => expect(r2.current.item?.id).toBe("n1"))
    act(() => r2.current.next())
    act(() => r2.current.mark())
    expect((await appStore.snapshot()).reads).toHaveLength(0)
  })

  test("reads viene de read_log en localStore", async () => {
    const { result } = renderSession({
      notes: [makeNote("n1", 1), makeNote("n2", 2)] as unknown as Snapshot["notes"],
      reads: [
        readRow({ note_id: "n2", read_at: "2026-01-02T00:00:00Z" }),
        readRow({ note_id: "n2", read_at: "2026-01-03T00:00:00Z" }),
      ],
    })
    await waitFor(() => expect(result.current.item?.id).toBe("n1"))
    expect(result.current.reads).toBe(0)
    act(() => result.current.next())
    expect(result.current.item?.id).toBe("n2")
    expect(result.current.reads).toBe(2)
  })

  test("position = i / vistas: vacía con una vista, ← no achica vistas", async () => {
    const { result } = renderSession({
      notes: [makeNote("a", 1), makeNote("b", 2), makeNote("c", 3)] as unknown as Snapshot["notes"],
    })
    await waitFor(() => expect(result.current.length).toBe(3))

    expect(result.current.position).toBe("")
    act(() => result.current.next())
    expect(result.current.position).toBe("2 / 2")
    act(() => result.current.prev())
    expect(result.current.position).toBe("1 / 2")
    act(() => result.current.next())
    act(() => result.current.next())
    expect(result.current.position).toBe("3 / 3")
    act(() => result.current.next())
    expect(result.current.position).toBe("")
  })

  test("cola vacía arranca done", async () => {
    const { result } = renderSession({ notes: [] as unknown as Snapshot["notes"] })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.done).toBe(true)
    expect(result.current.item).toBeNull()
    expect(result.current.card).toBeNull()
    expect(result.current.openNote).toBeUndefined()
    expect(result.current.position).toBe("")
    expect(result.current.length).toBe(0)
    act(() => result.current.next())
    act(() => result.current.prev())
    expect(result.current.index).toBe(0)
  })

  test("prefetch pide index + 1 sin sumar a vistas", async () => {
    const spy = vi.spyOn(appStore, "note")
    const { result } = renderSession({
      notes: [makeNote("a", 1), makeNote("b", 2), makeNote("c", 3)] as unknown as Snapshot["notes"],
    })
    await waitFor(() => expect(result.current.card?.note.id).toBe("a"))
    await waitFor(() => expect(spy).toHaveBeenCalledWith("b"))
    expect(result.current.position).toBe("") // prefetch no suma a vistas

    act(() => result.current.next())
    await waitFor(() => expect(spy).toHaveBeenCalledWith("c"))
    expect(result.current.position).toBe("2 / 2")
  })

  test("card latch: mantiene tarjeta anterior en lockstep mientras carga la siguiente (ADR 0025)", async () => {
    const { release } = gateNote("n2")
    const { result } = renderSession({
      notes: [makeNote("n1", 1), makeNote("n2", 2)] as unknown as Snapshot["notes"],
    })
    await waitFor(() => expect(result.current.card?.note.id).toBe("n1"))
    expect(result.current.openNote?.id).toBe("n1")
    expect(result.current.card?.isFirst).toBe(true)
    expect(result.current.card?.position).toBe("")

    act(() => result.current.next())
    // item ya avanzó a n2, pero n2 sigue cargando: openNote es undefined y card retiene n1 entero
    expect(result.current.item?.id).toBe("n2")
    expect(result.current.openNote).toBeUndefined()
    expect(result.current.card?.note.id).toBe("n1")
    expect(result.current.card?.isFirst).toBe(true)
    expect(result.current.card?.position).toBe("")

    release()
    await waitFor(() => expect(result.current.openNote?.id).toBe("n2"))
    expect(result.current.card?.note.id).toBe("n2")
    expect(result.current.card?.isFirst).toBe(false)
    expect(result.current.card?.position).toBe("2 / 2")
  })

  test("primera carga con nota demorada: card es null hasta que llega la nota", async () => {
    const { release } = gateNote("n1")
    const { result } = renderSession({
      notes: [makeNote("n1", 1)] as unknown as Snapshot["notes"],
    })
    await waitFor(() => expect(result.current.item?.id).toBe("n1"))
    expect(result.current.card).toBeNull()
    expect(result.current.openNote).toBeUndefined()

    release()
    await waitFor(() => expect(result.current.card?.note.id).toBe("n1"))
    expect(result.current.openNote?.id).toBe("n1")
  })

  test("removeCurrent poda nota del medio y prev() nunca la revive", async () => {
    const { result } = renderSession({
      notes: [makeNote("a", 1), makeNote("b", 2), makeNote("c", 3)] as unknown as Snapshot["notes"],
    })
    await waitFor(() => expect(result.current.card?.note.id).toBe("a"))

    act(() => result.current.next())
    await waitFor(() => expect(result.current.card?.note.id).toBe("b"))
    expect(result.current.position).toBe("2 / 2")

    act(() => result.current.removeCurrent())
    expect(result.current.length).toBe(2)
    expect(result.current.item?.id).toBe("c")
    expect(result.current.index).toBe(1)
    expect(result.current.position).toBe("2 / 2")

    act(() => result.current.prev())
    expect(result.current.item?.id).toBe("a")
    expect(result.current.index).toBe(0)
    expect(result.current.position).toBe("1 / 2")

    act(() => result.current.next())
    expect(result.current.item?.id).toBe("c") // b nunca revive
  })

  test("removeCurrent en la primera nota ajusta vistas y prev() se queda en la nueva primera", async () => {
    const { result } = renderSession({
      notes: [makeNote("a", 1), makeNote("b", 2)] as unknown as Snapshot["notes"],
    })
    await waitFor(() => expect(result.current.card?.note.id).toBe("a"))

    act(() => result.current.removeCurrent())
    expect(result.current.length).toBe(1)
    expect(result.current.item?.id).toBe("b")
    expect(result.current.index).toBe(0)
    expect(result.current.position).toBe("")

    act(() => result.current.prev())
    expect(result.current.item?.id).toBe("b")
  })

  test("removeCurrent en la última nota pasa a done y prev() vuelve a la anterior sin revivir la borrada", async () => {
    const { result } = renderSession({
      notes: [makeNote("a", 1), makeNote("b", 2)] as unknown as Snapshot["notes"],
    })
    await waitFor(() => expect(result.current.length).toBe(2))

    act(() => result.current.next())
    expect(result.current.item?.id).toBe("b")

    act(() => result.current.removeCurrent())
    expect(result.current.length).toBe(1)
    expect(result.current.done).toBe(true)
    expect(result.current.item).toBeNull()
    expect(result.current.card).toBeNull()

    act(() => result.current.prev())
    expect(result.current.done).toBe(false)
    expect(result.current.item?.id).toBe("a")
    expect(result.current.position).toBe("")
  })

  test("removeCurrent en la única nota pasa a done y no re-congela la cola", async () => {
    const { result } = renderSession({
      notes: [makeNote("a", 1)] as unknown as Snapshot["notes"],
    })
    await waitFor(() => expect(result.current.card?.note.id).toBe("a"))

    act(() => result.current.removeCurrent())
    expect(result.current.length).toBe(0)
    expect(result.current.done).toBe(true)
    expect(result.current.item).toBeNull()
    expect(result.current.card).toBeNull()
  })

  test("removeCurrent cuando done es no-op", async () => {
    const { result } = renderSession({
      notes: [makeNote("a", 1)] as unknown as Snapshot["notes"],
    })
    await waitFor(() => expect(result.current.length).toBe(1))
    act(() => result.current.next())
    expect(result.current.done).toBe(true)

    act(() => result.current.removeCurrent())
    expect(result.current.length).toBe(1)
    expect(result.current.done).toBe(true)
  })
})
