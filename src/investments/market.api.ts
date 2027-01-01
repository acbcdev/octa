import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query"
import { SNAPSHOT_KEY, useSnapshot } from "@/core/lib/snapshot"
import { store } from "@/core/store"
import type { MarketGroup } from "@/core/store/types"
import type { Asset } from "@/core/types/database"
import { INDICATORS } from "@/investments/indicators"
import { STALE_MS } from "@/investments/market"
import { colombiaDay, todayTrm, type Trm } from "@/investments/trm"

const MARKET_KEY = ["market"]
const DRAWDOWN_STALE_MS = 6 * 60 * 60_000

// La última TRM buena, para cuando las dos fuentes fallan.
const TRM_KEY = "octa:trm"

function savedTrm(): Trm | undefined {
  try {
    return JSON.parse(localStorage.getItem(TRM_KEY) ?? "null") ?? undefined
  } catch {
    return undefined
  }
}

const TRM_QUERY = queryOptions({
  queryKey: ["trm-today"],
  queryFn: async () => {
    const trm = await todayTrm()
    try {
      localStorage.setItem(TRM_KEY, JSON.stringify(trm))
    } catch {
      // Sin espacio para guardarla, la de hoy igual sirve.
    }
    return trm
  },
  initialData: savedTrm,
  // La de un día no cambia. La de otro día se ve, con su fecha, mientras llega la de hoy.
  staleTime: ({ state }) => (state.data?.day === colombiaDay(new Date()) ? Infinity : 0),
  retry: false,
})

// La TRM con la que se pasa a pesos lo que se tiene. Sin Operaciones no hace falta.
export function useTodayTrm() {
  const { data: needed = false } = useSnapshot((snap) => snap.operations.length > 0)
  const query = useQuery({ ...TRM_QUERY, enabled: needed })
  return { ...query, needed }
}

// Precios y TRM (ADR 0033). Quien lo monta los pide: al abrir, y otra vez al volver pasados 15
// minutos. El servidor decide qué precio está viejo; `refresh` pide todo.
export function useMarket() {
  const client = useQueryClient()
  const trm = useTodayTrm()
  const options = (force: boolean) => ({
    queryKey: MARKET_KEY,
    queryFn: async () => {
      const result = await store.refreshMarket(force)
      // Lo nuevo quedó en la base: el Snapshot lo relee.
      if (result.updated > 0) await client.invalidateQueries({ queryKey: SNAPSHOT_KEY })
      return result
    },
    staleTime: STALE_MS,
    retry: false,
  })
  // El modo local no tiene Inversiones.
  const { data, isError, isFetching } = useQuery({
    ...options(false),
    enabled: store.mode === "supabase",
  })

  const refresh = async () => {
    // El botón no se cuelga del pedido de apertura, que puede no pedir nada.
    await client.cancelQueries({ queryKey: MARKET_KEY })
    // El error queda en cada query y sale por `error`.
    await Promise.allSettled([
      client.fetchQuery({ ...options(true), staleTime: 0 }),
      trm.needed && client.fetchQuery({ ...TRM_QUERY, staleTime: 0 }),
      client.refetchQueries({ queryKey: SERIES_KEY, type: "active" }),
    ])
  }

  const failed = [...(data?.failed ?? []), ...(trm.isError ? ["TRM"] : [])].join(", ")
  const error = isError
    ? `No se actualizaron los precios${trm.isError ? " ni la TRM" : ""}.`
    : failed
      ? `No se actualizó: ${failed}.`
      : null

  return { refresh, refreshing: isFetching || trm.isFetching, error }
}

// La mayor caída del Activo que se mira: no queda en el Snapshot. Sólo cambia si hay un cierre nuevo.
export function useDrawdown({ symbol, kind }: Pick<Asset, "symbol" | "kind">) {
  return useQuery({
    queryKey: ["drawdown", kind, symbol],
    queryFn: () => store.assetDrawdown({ symbol, kind }),
    staleTime: DRAWDOWN_STALE_MS,
    retry: false,
  })
}

const SERIES_KEY = ["market-series"]

// El mercado general: se lee de la función, no queda en el Snapshot.
export function useMarketSeries(group: MarketGroup) {
  const { data, isPending, isError } = useQuery({
    queryKey: [...SERIES_KEY, group],
    queryFn: () => store.marketSeries(group),
    staleTime: STALE_MS,
    retry: false,
  })
  const missing = data
    ? INDICATORS[group].filter((i) => !data.some((s) => s.id === i.id)).map((i) => i.name)
    : []
  return {
    series: data ?? [],
    isPending,
    error: isError
      ? "No se actualizó el mercado."
      : missing.length > 0
        ? `No se actualizó: ${missing.join(", ")}.`
        : null,
  }
}

// Va en el shell: abrir octa en cualquier pantalla actualiza lo viejo.
export function MarketSync() {
  useMarket()
  return null
}
