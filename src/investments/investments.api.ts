import { useQuery, useQueryClient } from "@tanstack/react-query"
import { SNAPSHOT_KEY, useSnapshot, useSnapshotMutation } from "@/core/lib/snapshot"
import { store } from "@/core/store"
import type { OperationInput, Snapshot } from "@/core/store/types"
import type { Asset, Operation } from "@/core/types/database"
import { portfolio } from "@/investments/portfolio"
import { trmOn } from "@/investments/trm"

export function useInvestments() {
  // Sin TRM vigente ni precios todavía: el valor y la ganancia de lo que se tiene quedan vacíos.
  return useSnapshot((snap) => portfolio(snap.assets, snap.operations, null))
}

// La fila que la pantalla necesita ver ya, antes de que llegue el refetch (ADR 0008).
function useSeed() {
  const qc = useQueryClient()
  return (seed: (snap: Snapshot) => Snapshot) =>
    qc.setQueryData<Snapshot>(SNAPSHOT_KEY, (snap) => snap && seed(snap))
}

type NewAsset = Pick<Asset, "id" | "symbol" | "name" | "kind">

export function useAddAsset() {
  const seed = useSeed()
  return useSnapshotMutation((asset: NewAsset) => store.save("assets", asset, { create: true }), {
    onSuccess: (_, asset) =>
      seed((snap) => ({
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
      })),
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
  const seed = useSeed()
  return useSnapshotMutation(
    ({ create, ...input }: OperationValues & { id: string; create: boolean }) =>
      store.save("operations", input, { create }),
    {
      onSuccess: (_, { create, ...input }) =>
        seed((snap) => {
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
        }),
    },
  )
}
