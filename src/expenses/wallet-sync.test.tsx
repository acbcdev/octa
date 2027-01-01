import { act, cleanup, screen, waitFor } from "@testing-library/react"
import * as fc from "fast-check"
import { toast } from "sonner"
import type { WalletNotice } from "@/core/native/wallet"
import { useSnapshot } from "@/core/lib/snapshot"
import { store as appStore } from "@/core/store"
import { learnedCards, useSaveMovement } from "@/expenses/expenses.api"
import { balances } from "@/expenses/ledger"
import { captureWallet, WalletSync } from "@/expenses/wallet-sync"
import { account, movement } from "@/test/expenses"
import { renderApp } from "@/test/harness"

vi.mock("@/core/store", async () => {
  const { localStore } = await import("@/core/store/local-store")
  return { store: localStore() }
})

let waiting: WalletNotice[] = []
let posted = () => {}
let removeFails = false
vi.mock("@/core/native/wallet", () => ({
  walletNotices: async () => waiting,
  removeWalletNotices: async (keys: string[]) => {
    if (removeFails) {
      removeFails = false
      throw new Error("disco")
    }
    waiting = waiting.filter((n) => !keys.includes(n.key))
  },
  onWalletNotice: (listener: () => void) => {
    posted = listener
    return () => {}
  },
}))

beforeEach(() => {
  waiting = []
  removeFails = false
  localStorage.clear()
})
afterEach(() => vi.restoreAllMocks())

const pay = (key: string, title = "Éxito"): WalletNotice => ({
  key,
  title,
  text: "$25.000 con Visa •••• 1234",
  at: Date.now(),
})
const NOTHING = { accounts: [], movements: [] }

test("un pago entra una sola vez, aunque la notificación vuelva después de borrarlo", async () => {
  waiting = [pay("a"), pay("b", "Juan Valdez")]
  expect((await captureWallet(NOTHING)).added).toHaveLength(2)
  expect(waiting).toEqual([])
  const { movements } = await appStore.snapshot()
  expect(movements.map((m) => m.description)).toEqual(["Éxito", "Juan Valdez"])

  waiting = [pay("a")]
  expect((await captureWallet({ accounts: [], movements })).added).toEqual([])
  await appStore.softDelete("movements", movements[0].id)
  waiting = [pay("a")]
  expect((await captureWallet(NOTHING)).added).toEqual([])
  expect(waiting).toEqual([])
  expect((await appStore.snapshot()).movements).toHaveLength(1)
})

test("lo que no se pudo guardar y lo que no es un pago siguen en el teléfono", async () => {
  const promo = { ...pay("promo"), text: "Tu tarjeta está lista" }
  waiting = [promo, pay("a"), pay("b")]
  const save = appStore.save
  let calls = 0
  vi.spyOn(appStore, "save").mockImplementation((...args) =>
    ++calls === 2 ? Promise.reject(new Error("sin red")) : save(...args),
  )
  expect((await captureWallet(NOTHING)).added).toHaveLength(1)
  expect(waiting.map((n) => n.key)).toEqual(["promo", "b"])
  expect((await captureWallet(NOTHING)).added).toHaveLength(1)
  expect(waiting.map((n) => n.key)).toEqual(["promo"])
})

test("si Wallet vuelve a publicar el pago a los segundos, no entra dos veces", async () => {
  const at = Date.now()
  const settled: Parameters<typeof captureWallet>[1] = new Map()
  waiting = [pay(`0|w|7|${at}`)]
  expect((await captureWallet(NOTHING, settled)).added).toHaveLength(1)
  waiting = [pay(`0|w|7|${at + 3000}`)]
  expect((await captureWallet(NOTHING, settled)).added).toEqual([])
  expect(waiting).toEqual([])
  waiting = [pay(`0|w|7|${at + 6000}`)]
  expect((await captureWallet(await appStore.snapshot())).added).toEqual([])
  expect((await appStore.snapshot()).movements).toHaveLength(1)
})

function Count() {
  const { data } = useSnapshot((s) => s.movements.length)
  return <output>{data}</output>
}

test("con la app abierta, el pago aparece solo", async () => {
  const notify = vi.spyOn(toast, "success")
  renderApp(
    <>
      <Count />
      <WalletSync />
    </>,
  )
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("0"))
  waiting = [pay("a")]
  await act(async () => posted())
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("1"))
  expect(notify).toHaveBeenCalledTimes(1)
  expect(notify.mock.calls[0][0]).toContain("Éxito")
})

// Todo pago termina guardado una vez, fuera del teléfono y a la vista, falle lo que falle en el medio.
const step = fc.constantFrom("pay", "open", "lost", "unanswered", "removeFails")
test("ningún pago se pierde, se repite ni queda oculto", async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(step, { maxLength: 10 }), async (steps) => {
      cleanup()
      vi.restoreAllMocks()
      waiting = []
      removeFails = false
      localStorage.clear()
      let next: string | null = null
      const save = appStore.save
      vi.spyOn(appStore, "save").mockImplementation((async (...args: Parameters<typeof save>) => {
        const fault = next
        next = null
        if (fault === "lost") throw new Error("no llegó")
        const result = await save(...args)
        if (fault === "unanswered") throw new Error("llegó, sin respuesta")
        return result
      }) as typeof save)
      renderApp(
        <>
          <Count />
          <WalletSync />
        </>,
      )
      const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 2)))
      await settle()
      let paid = 0
      for (const what of steps) {
        if (what === "pay") waiting = [...waiting, pay(`k${paid++}`)]
        if (what === "pay" || what === "open") act(() => posted())
        else if (what === "removeFails") removeFails = true
        else next = what
        await settle()
      }
      next = null
      removeFails = false
      act(() => posted())
      await settle()
      const { movements } = await appStore.snapshot()
      expect(movements.map((m) => m.capture_key).toSorted()).toEqual(
        Array.from({ length: paid }, (_, i) => `k${i}`).toSorted(),
      )
      expect(waiting).toEqual([])
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(String(paid)))
    }),
    { numRuns: 60 },
  )
}, 20_000)

test("una tarjeta es de una sola cuenta: la última elegida", () => {
  const accounts = [account({ id: "a", cards: ["1234", "9"] }), account({ id: "b" })]
  expect(learnedCards(accounts, { card: "1234", account_id: "b" })).toEqual([
    { id: "a", cards: ["9"] },
    { id: "b", cards: ["1234"] },
  ])
  expect(learnedCards(accounts, { card: "1234", account_id: "a" })).toEqual([])
  expect(learnedCards(accounts, { card: null, account_id: "a" })).toEqual([])
})

test("elegirle cuenta a un pago le da también los otros de esa tarjeta", async () => {
  const first = movement({ id: "m", card: "1234", amount: 10, capture_key: "x" })
  function Assign() {
    const save = useSaveMovement()
    useSnapshot((s) => s)
    return (
      <button
        type="button"
        onClick={() => save.mutate({ ...first, account_id: "a", create: false })}
      >
        asignar
      </button>
    )
  }
  const { store } = renderApp(<Assign />, {
    accounts: [account({ id: "a" })],
    movements: [first, movement({ card: "1234", amount: 5, capture_key: "y" })],
  })
  act(() => screen.getByRole("button").click())
  await waitFor(async () => {
    const snap = await store.snapshot()
    expect(balances(snap.accounts, snap.movements)[0].sums).toEqual([["COP", -15]])
  })
})
