import {
  EMPTY_SNAPSHOT,
  type AssetMatch,
  type AssetQuote,
  type Drawdown,
  type MarketRefresh,
  type MarketGroup,
  type MarketSeries,
  type Snapshot,
  type Store,
} from "@/core/store/types"
import type { Asset, Company, FiscalYear, Habit, Notebook, Operation } from "@/core/types/database"

// Filas de Inversiones para tests. `day` hace también de `created_at`.

// Las fechas y horas cambian con el ICU del sistema ("p.m." en macOS, "p. m." en Linux): las pruebas
// preguntan al formateador de la app. `shown` deja el texto como lo compara `toHaveTextContent`.
export const shown = (text: string) => text.replace(/\s+/g, " ")

export function asset(over: Partial<Asset> = {}): Asset {
  return {
    id: crypto.randomUUID(),
    user_id: "u",
    symbol: "AAPL",
    name: "Apple",
    kind: "stock",
    price: null,
    price_currency: null,
    price_source: null,
    price_at: null,
    splits: [],
    company: null,
    deleted_at: null,
    created_at: "2026-01-01",
    ...over,
  }
}

// Una empresa con cifras inventadas: un año fiscal por cada EPS, el último 2025, y 100 acciones. Sin
// más, la caja libre por acción es igual a la EPS, el valor en libros 10 y el cierre 10 veces el
// promedio de 3 años de la EPS, así que cada método da 10 veces ese promedio.
export function company(
  eps: number[],
  year: (y: FiscalYear, i: number) => Partial<FiscalYear> = () => ({}),
  sic = "3571",
): Company {
  const years = eps.map((value, i): FiscalYear => {
    const end = 2026 - eps.length + i
    const filed = `${end + 1}-02-01`
    const last3 = eps.slice(Math.max(0, i - 2), i + 1)
    const base: FiscalYear = {
      end: `${end}-12-31`,
      eps: { val: value, filed },
      shares: { val: 100, filed },
      dividend: { val: 1, filed },
      paysDividend: true,
      netIncome: value * 100,
      cfo: value * 100 + 100,
      capex: 100,
      equity: 1000,
      assetsCurrent: 300,
      liabilitiesCurrent: 100,
      close: { month: `${end}-12`, price: (10 * last3.reduce((a, b) => a + b, 0)) / last3.length },
    }
    return { ...base, ...year(base, i) }
  })
  return { source: "SEC EDGAR", fetched_at: "2026-03-10T00:00:00.000Z", sic, years }
}

type Common = Partial<
  Pick<Operation, "id" | "day" | "currency" | "fee" | "rate" | "reason" | "import_key">
>

const common = (asset_id: string, over: Common) => ({
  id: crypto.randomUUID(),
  user_id: "u",
  asset_id,
  day: "2026-01-01",
  currency: "USD" as const,
  fee: 0,
  rate: 4000,
  reason: null,
  import_key: null,
  deleted_at: null,
  created_at: over.day ?? "2026-01-01",
  ...over,
})

export const buy = (
  asset_id: string,
  quantity: number,
  price: number,
  over: Common = {},
): Operation => ({ ...common(asset_id, over), type: "buy", quantity, price, amount: null })

export const sell = (
  asset_id: string,
  quantity: number,
  price: number,
  over: Common = {},
): Operation => ({ ...common(asset_id, over), type: "sell", quantity, price, amount: null })

export const dividend = (asset_id: string, amount: number, over: Common = {}): Operation => ({
  ...common(asset_id, over),
  type: "dividend",
  quantity: null,
  price: null,
  amount,
})

export const deposit = (amount: number, over: Common = {}): Operation => ({
  ...common(null as unknown as string, over),
  asset_id: null,
  type: "deposit",
  quantity: null,
  price: null,
  amount,
})

export const withdrawal = (amount: number, over: Common = {}): Operation => ({
  ...common(null as unknown as string, over),
  asset_id: null,
  type: "withdrawal",
  quantity: null,
  price: null,
  amount,
})

// La función `market`: cada test decide qué hace.
export const market = {
  refresh: async (_force: boolean): Promise<MarketRefresh> => ({ updated: 0, failed: [] }),
  search: async (_query: string): Promise<AssetMatch[]> => [],
  quotes: [] as AssetQuote[],
  drawdown: async (_symbol: string): Promise<Drawdown | null> => null,
  series: async (_group: MarketGroup): Promise<MarketSeries[]> => [],
}

// Las tablas de Inversiones en memoria, con la semántica del adapter de Supabase: sin `id` es alta,
// con `id` edición, `create` es alta con id del cliente, y el borrado es lógico. El modo local no
// sirve para esto: no soporta Inversiones.
export const db = {
  assets: [] as Asset[],
  operations: [] as Operation[],
  notebooks: [] as Notebook[],
  notes: [] as Snapshot["notes"],
  habits: [] as Habit[],
  saved: [] as Snapshot["saved"],
  due: [] as Snapshot["due"],
  goals: [] as Snapshot["goals"],
  goalLog: [] as Snapshot["goalLog"],
}

type Row = { id: string; deleted_at: string | null }
const live = <T extends Row>(rows: T[]) => rows.filter((r) => !r.deleted_at)

export function fakeStore(): Pick<
  Store,
  | "mode"
  | "snapshot"
  | "save"
  | "softDelete"
  | "importOperations"
  | "importedKeys"
  | "refreshMarket"
  | "searchAssets"
  | "quoteAssets"
  | "assetDrawdown"
  | "marketSeries"
> {
  return {
    mode: "supabase",
    refreshMarket: (force) => market.refresh(force),
    searchAssets: (query) => market.search(query),
    quoteAssets: async (assets) =>
      market.quotes.filter((q) => assets.some((a) => a.kind === q.kind && a.symbol === q.symbol)),
    assetDrawdown: ({ symbol }) => market.drawdown(symbol),
    marketSeries: (group) => market.series(group),
    async snapshot() {
      return {
        ...EMPTY_SNAPSHOT,
        ...db,
        assets: live(db.assets),
        operations: live(db.operations),
      }
    },
    async save(entity, input, opts) {
      const rows = db[entity as keyof typeof db] as Row[]
      const { id, ...values } = input as Partial<Row>
      const current = !opts?.create && rows.find((r) => r.id === id)
      if (current) Object.assign(current, values)
      else {
        const base = entity === "assets" ? asset() : buy("", 0, 0)
        rows.push({ ...base, ...values, id: id ?? crypto.randomUUID() } as Row)
      }
      return undefined as never
    },
    async softDelete(entity, id) {
      const rows = db[entity as keyof typeof db] as Row[]
      rows.find((r) => r.id === id)!.deleted_at = new Date().toISOString()
    },
    async importedKeys() {
      return db.operations.flatMap((op) => op.import_key ?? [])
    },
    // Como `import_operations` (migraciones 0019 y 0020): una clave que ya existe se omite, aunque
    // su Operación esté borrada, y sólo se crean los Activos de filas nuevas con Activo.
    async importOperations(batch) {
      const known = new Set(db.operations.map((op) => op.import_key))
      const added = batch.filter((op) => !known.has(op.import_key))
      for (const { kind, symbol, name, ...values } of added) {
        if (!kind || !symbol) {
          db.operations.push({ ...deposit(0), ...values } as Operation)
          continue
        }
        let owner = live(db.assets).find((a) => a.kind === kind && a.symbol === symbol)
        if (!owner) db.assets.push((owner = asset({ kind, symbol, name: name ?? symbol })))
        db.operations.push({ ...buy(owner.id, 0, 0), ...values } as Operation)
      }
      return added.map((op) => op.import_key)
    },
  }
}
