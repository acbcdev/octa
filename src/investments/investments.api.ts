import { useEffect, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useSnapshot, useSnapshotMutation } from "@/core/lib/snapshot"
import { store } from "@/core/store"
import type { AssetMatch, OperationInput } from "@/core/store/types"
import type { Asset, Operation } from "@/core/types/database"
import { planImport, type ImportRow } from "@/investments/import"
import { STALE_MS } from "@/investments/market"
import { useTodayTrm } from "@/investments/market.api"
import { portfolio } from "@/investments/portfolio"
import { trmOn } from "@/investments/trm"

export function useInvestments() {
  const { data: trm = null } = useTodayTrm()
  // Sin precio o sin TRM, el valor y la ganancia de lo que se tiene quedan vacíos.
  return useSnapshot((snap) => ({
    ...portfolio(snap.assets, snap.operations, trm?.rate ?? null),
    trm,
  }))
}

type NewAsset = Pick<Asset, "id" | "symbol" | "name" | "kind">

export function useAddAsset() {
  return useSnapshotMutation((asset: NewAsset) => store.save("assets", asset, { create: true }), {
    sow: (snap, asset) =>
      snap && {
        ...snap,
        assets: [
          ...snap.assets,
          {
            ...asset,
            user_id: "",
            price: null,
            price_currency: null,
            price_source: null,
            price_at: null,
            splits: [],
            company: null,
            deleted_at: null,
            created_at: new Date().toISOString(),
          },
        ],
      },
  })
}

// La Tasa de compra por defecto es la TRM oficial de ese día (CONTEXT.md).
export function useTrm(day: string, enabled: boolean) {
  return useQuery({
    queryKey: ["trm", day],
    queryFn: () => trmOn(day),
    enabled: enabled && !!day,
    staleTime: Infinity,
    retry: false,
  })
}

export type OperationValues = Required<
  Pick<
    OperationInput,
    | "asset_id"
    | "type"
    | "day"
    | "quantity"
    | "price"
    | "amount"
    | "currency"
    | "fee"
    | "rate"
    | "reason"
  >
>

// Soft delete (ADR 0002): sale del Snapshot ya, y vuelve sola si el borrado falla.
export function useDeleteOperation() {
  return useSnapshotMutation((id: string) => store.softDelete("operations", id), {
    sow: (snap, id) =>
      snap && { ...snap, operations: snap.operations.filter((op) => op.id !== id) },
  })
}

export function useSaveOperation() {
  return useSnapshotMutation(
    ({ create, ...input }: OperationValues & { id: string; create: boolean }) =>
      store.save("operations", input, { create }),
    {
      sow: (snap, { create, ...input }) => {
        if (!snap) return snap
        const before = create
          ? {
              user_id: "",
              import_key: null,
              deleted_at: null,
              created_at: new Date().toISOString(),
            }
          : snap.operations.find((op) => op.id === input.id)
        const row = { ...before, ...input } as Operation
        return { ...snap, operations: [...snap.operations.filter((op) => op.id !== row.id), row] }
      },
    },
  )
}

type Importing = { broker: string; rows: ImportRow[]; already: ReadonlySet<string> }

// Guarda las filas que no están en `already` y devuelve cuántas se crearon. Repetirla no duplica.
export function useImportOperations(onImported: (count: number) => void) {
  return useSnapshotMutation(
    async ({ broker, rows, already }: Importing) =>
      (await store.importOperations(await planImport(broker, rows, trmOn, already))).length,
    { onSuccess: onImported },
  )
}

// Las claves de lo ya importado: la pantalla las compara con las del archivo antes de guardar.
export async function importedKeys(): Promise<ReadonlySet<string>> {
  try {
    return new Set(await store.importedKeys())
  } catch {
    throw new Error("No se pudo consultar lo ya importado.")
  }
}

// Buscar para agregar un Activo. Mientras llega lo nuevo se ve lo anterior, marcado `stale`.
export function useAssetSearch(query: string) {
  const typed = query.trim()
  const [settled, setSettled] = useState(typed)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(typed), 250)
    return () => clearTimeout(timer)
  }, [typed])
  const search = useQuery({
    queryKey: ["asset-search", settled.toUpperCase()],
    queryFn: () => store.searchAssets(settled),
    enabled: !!settled,
    placeholderData: keepPreviousData,
    staleTime: STALE_MS,
    retry: false,
  })
  return {
    found: typed ? (search.data ?? []) : [],
    stale: typed !== settled || search.isFetching,
    failed: !!typed && search.isError,
  }
}

// Cotizaciones de ahora. Sin ellas los Activos se agregan igual.
export function useQuotes(assets: AssetMatch[]) {
  const { data = [] } = useQuery({
    queryKey: ["asset-quotes", assets.map((a) => `${a.kind}-${a.symbol}`)],
    queryFn: () => store.quoteAssets(assets),
    enabled: assets.length > 0,
    staleTime: STALE_MS,
    retry: false,
  })
  return (asset: AssetMatch) => data.find((q) => q.kind === asset.kind && q.symbol === asset.symbol)
}
