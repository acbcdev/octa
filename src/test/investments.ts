import { EMPTY_SNAPSHOT, type MarketRefresh, type Store } from "@/core/store/types"
import type { Asset, Operation, Trm } from "@/core/types/database"

// Filas de Inversiones para tests. `day` hace también de `created_at`.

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

// La función `market`: cada test decide qué hace.
export const market = {
  refresh: async (_force: boolean): Promise<MarketRefresh> => ({ updated: 0, failed: [] }),
}

// Las tablas de Inversiones en memoria, con la semántica del adapter de Supabase: sin `id` es alta,
// con `id` edición, `create` es alta con id del cliente, y el borrado es lógico. El modo local no
// sirve para esto: no soporta Inversiones.
export const db = {
  assets: [] as Asset[],
  operations: [] as Operation[],
  trm: null as Trm | null,
}

type Row = { id: string; deleted_at: string | null }
const live = <T extends Row>(rows: T[]) => rows.filter((r) => !r.deleted_at)

export function fakeStore(): Pick<
  Store,
  "mode" | "snapshot" | "save" | "softDelete" | "refreshMarket"
> {
  return {
    mode: "supabase",
    refreshMarket: (force) => market.refresh(force),
    async snapshot() {
      return {
        ...EMPTY_SNAPSHOT,
        assets: live(db.assets),
        operations: live(db.operations),
        trm: db.trm,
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
  }
}
