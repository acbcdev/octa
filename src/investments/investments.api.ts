import { useQuery } from "@tanstack/react-query"
import { useSnapshot, useSnapshotMutation } from "@/core/lib/snapshot"
import { store } from "@/core/store"
import type { OperationInput } from "@/core/store/types"
import type { Asset, ImportedOperation, Operation } from "@/core/types/database"
import { planImport } from "@/investments/import"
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

// Lo que se ve antes de confirmar es el mismo lote que se guarda. `id` distingue cada vez que se
// elige un archivo: un File no sirve de clave.
export function useXtbExport(id: string, file: File) {
  return useQuery({
    queryKey: ["xtb-export", id],
    queryFn: async () => {
      // Aparte: este módulo entra en la carga inicial (la sección de Hoy) y el lector no.
      const { readXtb } = await import("@/investments/xtb")
      const { rows, skipped } = await readXtb(file)
      return { batch: await planImport("xtb", rows, trmOn), skipped }
    },
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  })
}

export function useImportOperations() {
  return useSnapshotMutation((batch: ImportedOperation[]) => store.importOperations(batch))
}
