import { useCallback, useState } from "react"
import { useLocation, useNavigate, useParams } from "react-router-dom"
import { ChevronLeft, CircleAlert, Plus, RotateCw } from "lucide-react"
import { useIsMobile } from "@/core/hooks/use-mobile"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { cn } from "@/core/lib/utils"
import { store } from "@/core/store"
import { Badge } from "@/core/ui/badge"
import { Button } from "@/core/ui/button"
import { Card } from "@/core/ui/card"
import { Skeleton } from "@/core/ui/skeleton"
import { AddAsset } from "@/investments/add-asset"
import { useCurrency } from "@/investments/currency"
import { Detail } from "@/investments/detail"
import { pricesAt } from "@/investments/format"
import { ImportFile } from "@/investments/import-file"
import { useInvestments } from "@/investments/investments.api"
import { useMarket } from "@/investments/market.api"
import { Market } from "@/investments/market-view"
import { NoAssets } from "@/investments/no-assets"
import { Operations } from "@/investments/operations"
import { ALL, MARKET, Overview } from "@/investments/overview"
import type { Portfolio as PortfolioData } from "@/investments/portfolio"
import type { Trm } from "@/investments/trm"
import type { Asset } from "@/core/types/database"
import { route, ROUTES } from "@/routes"

const PAGE = "fade-in mx-auto max-w-shell px-4 pt-9 pb-16 max-md:pt-3 sm:px-8"
const TITLE = "text-2xl font-semibold tracking-tight max-md:text-xl"
// Con menos ancho que éste el detalle no cabe junto a la lista.
const SIDE_BY_SIDE = 672
const COLUMNS = "grid-cols-[min(26rem,45%)_minmax(0,1fr)]"

export function Investments() {
  // El modo local no guarda Activos ni Operaciones.
  if (store.mode === "local")
    return (
      <div className={PAGE}>
        <header className="flex flex-wrap items-center gap-3">
          <h1 className={TITLE}>Inversiones</h1>
          <Badge>Requiere cuenta</Badge>
        </header>
      </div>
    )
  return <Account />
}

function Account() {
  const { assetId } = useParams()
  const navigate = useNavigate()
  const { state } = useLocation()
  // Cambiar la moneda en Ajustes redibuja toda la pantalla: el prefijo de cada cifra depende de ella.
  useCurrency()
  // Lista y detalle van por separado en mobile y cuando no caben: ventana angosta o panel del Agente
  // abierto. Se mide la pantalla porque el ancho del panel es ajustable.
  const mobile = useIsMobile()
  const [narrow, setNarrow] = useState(false)
  const measure = useCallback((page: HTMLDivElement) => {
    const observer = new ResizeObserver(([entry]) =>
      setNarrow(entry.contentRect.width < SIDE_BY_SIDE),
    )
    observer.observe(page)
    return () => observer.disconnect()
  }, [])
  const stacked = mobile || narrow
  const [adding, setAdding] = useState(false)
  const { data } = useInvestments()
  const assets = data ? [...data.holdings.map((h) => h.asset), ...data.watched] : []
  const market = useMarket()
  // Sin Activos no hay nada que actualizar ni de qué avisar.
  const marketError = assets.length > 0 && market.error

  // El detalle tiene URL propia (ADR 0032). Con las dos columnas, cambiar de fila reemplaza la
  // entrada: así "atrás" vuelve al portafolio y no recorre cada selección.
  const fromList = !!(state as { fromList?: boolean } | null)?.fromList
  const select = (id: string) =>
    navigate(route.investments(id), {
      replace: !stacked && !!assetId,
      state: { fromList: assetId ? fromList : true },
    })
  const back = () => (fromList ? navigate(-1) : navigate(ROUTES.investments, { replace: true }))

  useSafeHotkeys("n", () => setAdding(true), { preventDefault: true })
  useSafeHotkeys("r", market.refresh, { enabled: assets.length > 0 && !market.refreshing })
  // Los overlays de Radix consumen su propio Esc (preventDefault): ese no es para volver.
  useSafeHotkeys("escape", back, {
    enabled: !!assetId,
    ignoreEventWhen: (e) => e.defaultPrevented,
  })

  const empty = !!data && assets.length === 0 && data.cashFlows.length === 0
  return (
    <div ref={measure} className={PAGE}>
      <header className="mb-6 flex min-h-9 flex-wrap items-center gap-2 max-md:mb-4">
        <h1 className={cn(TITLE, "mr-auto")}>Inversiones</h1>
        {assets.length > 0 && (
          <Button
            variant="ghost"
            onClick={market.refresh}
            disabled={market.refreshing}
            title="Actualizar precios"
            // En 375 px no entra junto a los otros dos botones: va abajo del título.
            className="font-mono text-xs text-muted-foreground max-md:order-last max-md:-mt-3 max-md:h-11 max-md:basis-full max-md:justify-start max-md:px-0"
          >
            <RotateCw
              className={cn(market.refreshing && "animate-spin motion-reduce:animate-none")}
            />
            <span className="sr-only">Actualizar precios</span>
            {pricesAt(assets, data?.trm)}
          </Button>
        )}
        {data && !empty && (
          <div className="ml-auto flex items-center gap-2">
            <ImportFile />
            <Button
              variant="secondary"
              onClick={() => setAdding(true)}
              aria-label="Agregar activo"
              className="max-md:size-11 max-md:px-0"
            >
              <Plus />
              <span className="max-md:hidden">Agregar activo</span>
            </Button>
          </div>
        )}
      </header>
      {marketError && (
        <p role="alert" className="-mt-4 mb-6 flex items-start gap-2 text-sm">
          <CircleAlert className="mt-0.5 shrink-0 text-destructive" />
          {marketError}
        </p>
      )}
      {!data ? (
        <Loading stacked={stacked} />
      ) : empty ? (
        <NoAssets onAdd={() => setAdding(true)} />
      ) : (
        <Portfolio
          data={data}
          assets={assets}
          assetId={assetId}
          stacked={stacked}
          onSelect={select}
          onBack={back}
        />
      )}
      <AddAsset
        open={adding}
        onOpenChange={setAdding}
        assets={assets}
        onAdded={(id) => {
          setAdding(false)
          select(id)
        }}
      />
    </div>
  )
}

function Portfolio({
  data,
  assets,
  assetId,
  stacked,
  onSelect,
  onBack,
}: {
  data: PortfolioData & { trm: Trm | null }
  assets: Asset[]
  assetId: string | undefined
  stacked: boolean
  onSelect: (id: string) => void
  onBack: () => void
}) {
  const asset = assets.find((a) => a.id === assetId)
  // Sin elegir nada: "Todo" si la lista y el detalle van juntos, la lista si van por separado.
  const selected =
    asset?.id ?? (assetId === MARKET ? MARKET : assetId === ALL || !stacked ? ALL : null)

  // Un solo árbol para las dos disposiciones: al cambiar de ancho no se pierde el formulario abierto.
  return (
    <div className={cn(!stacked && ["grid items-start gap-8", COLUMNS])}>
      {(!stacked || !selected) && (
        <div className="min-w-0">
          <Overview portfolio={data} selected={selected} compact={!stacked} onSelect={onSelect} />
        </div>
      )}
      {stacked && selected && (
        <Button variant="ghost" onClick={onBack} className="mb-2 -ml-3 h-11">
          <ChevronLeft />
          Portafolio
        </Button>
      )}
      {selected && (
        <Card
          key={selected}
          className={cn(
            "gap-8 p-6 max-md:p-4",
            // El detalle se queda a la vista mientras se recorre la lista.
            !stacked && "sticky top-6 max-h-[calc(100dvh-5.5rem)] overflow-y-auto",
          )}
        >
          {selected === MARKET ? (
            <Market />
          ) : (
            <>
              <Detail portfolio={data} trm={data.trm} asset={asset} />
              <Operations holdings={data.holdings} cashFlows={data.cashFlows} asset={asset} />
            </>
          )}
        </Card>
      )}
    </div>
  )
}

function Loading({ stacked }: { stacked: boolean }) {
  return (
    <div className={cn("grid gap-8", !stacked && COLUMNS)}>
      <div className="flex flex-col gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-13 w-full" />
        ))}
      </div>
      {!stacked && (
        <Card className="gap-4 p-6">
          <Skeleton className="h-7 w-40" />
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-5 w-full" />
          ))}
        </Card>
      )}
    </div>
  )
}
