import { useQuery, useQueryClient } from "@tanstack/react-query"
import { SNAPSHOT_KEY } from "@/core/lib/snapshot"
import { store } from "@/core/store"
import { STALE_MS } from "@/investments/market"

const MARKET_KEY = ["market"]

// Precios y TRM (ADR 0033). Quien lo monta los pide: al abrir, y otra vez al volver pasados 15
// minutos. El servidor decide qué está viejo; `refresh` pide todo.
export function useMarket() {
  const client = useQueryClient()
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
    // El error queda en la query y sale por `error`.
    await client.fetchQuery({ ...options(true), staleTime: 0 }).catch(() => {})
  }

  const failed = data?.failed.join(", ")
  const error = isError
    ? "No se actualizaron los precios."
    : failed
      ? `No se actualizó: ${failed}.`
      : null

  return { refresh, refreshing: isFetching, error }
}

// Va en el shell: abrir octa en cualquier pantalla actualiza lo viejo.
export function MarketSync() {
  useMarket()
  return null
}
