import { LOCAL_STORE_PREFIX, localStore } from "@/core/store/local-store"
import type { AuthUser, Store, WriteInput } from "@/core/store/types"
import type { Asset, Operation } from "@/core/types/database"
import { STALE_MS } from "@/investments/market"
import { asset, buy, deposit } from "@/test/investments"
import { CATALOG, closes, drawdown, series, TEST_SOURCE } from "@/testing/market"

// La base de datos de prueba: se comporta como una cuenta (con Inversiones y Login) pero vive en el
// `localStorage` en memoria. Notas, notebooks y hábitos son los del adapter local, sin reimplementar.

export const USER_KEY = "octa-test:user"
const USER: AuthUser = { email: "prueba@octa.test" }

type Tables = { assets: Asset; operations: Operation }
const read = <K extends keyof Tables>(table: K): Tables[K][] =>
  JSON.parse(localStorage.getItem(LOCAL_STORE_PREFIX + table) ?? "[]")
const write = <K extends keyof Tables>(table: K, rows: Tables[K][]) =>
  localStorage.setItem(LOCAL_STORE_PREFIX + table, JSON.stringify(rows))
const live = <T extends { deleted_at: string | null }>(rows: T[]) =>
  rows.filter((r) => !r.deleted_at)

const isoNow = () => new Date().toISOString()

export function testStore(seed: number): Store {
  const local = localStore()
  const listeners = new Set<(user: AuthUser | null) => void>()
  const setUser = (user: AuthUser | null) => {
    if (user) localStorage.removeItem(USER_KEY)
    else localStorage.setItem(USER_KEY, "out")
    for (const notify of listeners) notify(user)
  }
  const lastClose = (a: Pick<Asset, "symbol" | "kind">) => closes(seed, a, new Date()).slice(-2)

  return {
    ...local,
    mode: "supabase",
    auth: {
      getUser: async () => (localStorage.getItem(USER_KEY) === "out" ? null : USER),
      onChange(notify) {
        listeners.add(notify)
        return () => listeners.delete(notify)
      },
      async signIn() {},
      // Cualquier código entra.
      async verifyOtp(email) {
        setUser({ email })
      },
      async signOut() {
        setUser(null)
        return true
      },
    },

    async snapshot() {
      return {
        ...(await local.snapshot()),
        assets: live(read("assets")),
        operations: live(read("operations")),
      }
    },

    async save(entity, input, opts) {
      if (entity !== "assets" && entity !== "operations") return local.save(entity, input, opts)
      const { id, ...values } = input as WriteInput["assets" | "operations"]
      const rows = read(entity) as (Asset | Operation)[]
      const next =
        id && !opts?.create
          ? rows.map((r) => (r.id === id ? { ...r, ...values } : r))
          : [
              ...rows,
              {
                ...(entity === "assets" ? asset() : buy("", 0, 0)),
                created_at: isoNow(),
                ...values,
                id: id ?? crypto.randomUUID(),
              },
            ]
      write(entity, next as never)
      return undefined as never
    },

    async softDelete(entity, id) {
      if (entity !== "operations") return local.softDelete(entity, id)
      write(
        "operations",
        read("operations").map((r) => (r.id === id ? { ...r, deleted_at: isoNow() } : r)),
      )
    },

    async importedKeys() {
      return read("operations").flatMap((op) => op.import_key ?? [])
    },
    async importOperations(batch) {
      const assets = read("assets")
      const operations = read("operations")
      const known = new Set(operations.map((op) => op.import_key))
      const added = batch.filter((op) => !known.has(op.import_key))
      for (const { kind, symbol, name, ...values } of added) {
        const stamp = { created_at: isoNow() }
        if (!kind || !symbol) {
          operations.push({ ...deposit(0), ...stamp, ...values } as Operation)
          continue
        }
        let owner = live(assets).find((a) => a.kind === kind && a.symbol === symbol)
        if (!owner) assets.push((owner = asset({ kind, symbol, name: name ?? symbol, ...stamp })))
        operations.push({ ...buy(owner.id, 0, 0), ...stamp, ...values } as Operation)
      }
      write("assets", assets)
      write("operations", operations)
      return added.map((op) => op.import_key)
    },

    async refreshMarket(force) {
      let updated = 0
      const rows = read("assets").map((a) => {
        const age = a.price_at ? Date.now() - new Date(a.price_at).getTime() : Infinity
        if (a.deleted_at || (!force && age < STALE_MS)) return a
        updated++
        const price = lastClose(a).at(-1)![1]
        return { ...a, price, price_currency: "USD", price_source: TEST_SOURCE, price_at: isoNow() }
      })
      if (updated) write("assets", rows)
      return { updated, failed: [] }
    },
    async searchAssets(query) {
      const q = query.trim().toLowerCase()
      return CATALOG.filter(
        (a) => a.symbol.toLowerCase().includes(q) || a.name.toLowerCase().includes(q),
      ).map(({ symbol, name, kind }) => ({ symbol, name, kind }))
    },
    async quoteAssets(assets) {
      return assets.map(({ symbol, kind }) => {
        const [before, last] = lastClose({ symbol, kind })
        return { symbol, kind, price: last[1], change: (last[1] / before[1] - 1) * 100 }
      })
    },
    assetDrawdown: async (a) => drawdown(closes(seed, a, new Date())),
    marketSeries: async (group) => series(seed, group, new Date()),
  }
}
