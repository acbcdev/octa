import { useCurrency } from "@/investments/currency"
import { lazy, Suspense, useEffect, useId, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { ROUTES, route } from "@/routes"
import { CircleAlert, Plus, RotateCw } from "lucide-react"
import { forceLoading, useSaveSample } from "@/core/lib/sample"
import { cn } from "@/core/lib/utils"
import { store } from "@/core/store"
import { Button } from "@/core/ui/button"
import { Card } from "@/core/ui/card"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import {
  heldText,
  money,
  percent,
  pricesAt,
  shortDay,
  signed,
  tone,
  type Cur,
} from "@/investments/format"
import { useInvestments } from "@/investments/investments.api"
import { useMarket } from "@/investments/market.api"
import { Excluded, FOCUS } from "@/investments/shared"
import { held, weights, type Holding, type Portfolio } from "@/investments/portfolio"
import { keepKeys, TodayList } from "@/investments/today-list"
import { TodayMap } from "@/investments/today-map"
import { TodayScatter } from "@/investments/today-scatter"
import { InvestmentsSkeleton } from "@/shell/skeletons"

// Se baja recién al abrirlo: Hoy es la carga inicial.
const AddAsset = lazy(() =>
  import("@/investments/add-asset").then((m) => ({ default: m.AddAsset })),
)

const ROW = "flex h-full min-w-0 flex-col rounded-lg bg-muted p-3 hover:bg-track"
const VIEWS = { list: "Lista", scatter: "Dispersión", map: "Mapa" } as const
type View = keyof typeof VIEWS
// La vista que toca en la próxima visita.
const NEXT_VIEW = "octa:investments-today-view"

// Un Activo que hoy se tiene y del que se sabe cuánto vale, en la moneda principal.
export type Row = {
  asset: Holding["asset"]
  value: number
  gain: number
  // Rendimiento sobre todo lo pagado por el Activo, en %. null = no se pagó nada (regalo, airdrop).
  pct: number | null
  // Parte del valor total, en %.
  weight: number
  // Cuánto debe subir para recuperar el costo de lo que se tiene, en %. 0 = ya lo recuperó.
  need: number
}

// La sección de Inversiones en Hoy: cuánto se ganó y dónde está la plata.
export function InvestmentsToday() {
  // El modo local no tiene Inversiones.
  return store.mode === "local" ? null : (
    <>
      <Section />
      <NewAsset />
    </>
  )
}

function Section() {
  const headingId = useId()
  const { data } = useInvestments()
  const market = useMarket()
  useSaveSample(!!data, { investments: data?.holdings.length ?? 0 })
  if (!data || forceLoading()) return <InvestmentsSkeleton />
  // Sin ningún Activo la sección no se dibuja (add-sections.tsx).
  if (data.holdings.length + data.watched.length === 0) return null
  if (data.holdings.length === 0) return <NoHoldings headingId={headingId} />
  const count = data.holdings.length
  const { holdings, watched, total, excluded, trm } = data
  const assets = [...holdings.map((h) => h.asset), ...watched]
  const Icon = market.error && !market.refreshing ? CircleAlert : RotateCw

  return (
    <section aria-labelledby={headingId} className="@container mb-8">
      <div data-section="inversiones" className="mb-4 flex items-center gap-3">
        <h2 id={headingId} className="text-xl font-semibold tracking-tight">
          <Link
            to={ROUTES.investments}
            className={cn(
              "group flex items-baseline gap-3 rounded-md max-md:flex-col max-md:items-start max-md:gap-0.5",
              FOCUS,
            )}
          >
            Inversiones
            <span className="mono-dim whitespace-nowrap transition-colors group-hover:text-foreground">
              {count} {count === 1 ? "activo" : "activos"}
            </span>
          </Link>
        </h2>
        <div className="ml-auto flex items-center gap-3 max-md:gap-2">
          {market.error && (
            <span role="alert" className="sr-only">
              {market.error}
            </span>
          )}
          <Button
            variant="ghost"
            onClick={market.refresh}
            disabled={market.refreshing}
            title={market.error ?? "Actualizar precios"}
            className="font-mono text-xs text-muted-foreground max-md:h-10 max-md:px-2"
          >
            <Icon
              className={cn(
                Icon === CircleAlert && "text-destructive",
                market.refreshing && "animate-spin motion-reduce:animate-none",
              )}
            />
            <span className="sr-only">Actualizar precios</span>
            {/* Si falló, la fecha de los últimos precios; la hora sola parecería al día. */}
            {pricesAt(assets, trm, market.error ? shortDay : undefined)}
          </Button>
          <Button variant="secondary" asChild className="max-md:h-10 max-md:px-4">
            <Link to={ROUTES.investments}>Todos</Link>
          </Button>
        </div>
      </div>
      <Summary holdings={holdings} total={total} excluded={excluded} />
    </section>
  )
}

// `?asset=1`. Fuera de la sección: el Activo se guarda antes que su compra, y ese cambio no puede
// desmontar el formulario.
function NewAsset() {
  const [params, setParams] = useSearchParams()
  const { data } = useInvestments()
  const close = () => setParams({}, { replace: true })
  return (
    data &&
    params.has("asset") && (
      <Suspense fallback={null}>
        <AddAsset
          open
          onOpenChange={close}
          assets={[...data.holdings.map((h) => h.asset), ...data.watched]}
          onAdded={close}
        />
      </Suspense>
    )
  )
}

// Sigue Activos, pero no compró ninguno. La pantalla Inversiones es la que ofrece importar o agregar a mano.
function NoHoldings({ headingId }: { headingId: string }) {
  return (
    <section aria-labelledby={headingId} className="mb-8">
      <div data-section="inversiones" className="mb-4 flex items-center gap-3">
        <h2 id={headingId} className="text-xl font-semibold tracking-tight">
          Inversiones
        </h2>
        <Button variant="secondary" asChild className="ml-auto max-md:h-10 max-md:px-4">
          <Link to={ROUTES.investments}>
            <Plus />
            Agregar
          </Link>
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">Sin inversiones.</p>
    </section>
  )
}

function rowsOf(holdings: Holding[], cur: Cur): Row[] {
  const known = holdings.flatMap(({ asset, position: p }) =>
    !p.incomplete && p.quantity > 0 && p.value && p.total
      ? [{ asset, value: p.value[cur], gain: p.total[cur], cost: p.cost[cur], paid: p.bought[cur] }]
      : [],
  )
  const weight = weights(holdings)
  return known
    .filter((r) => r.value > 0)
    .map(({ asset, value, gain, cost, paid }) => ({
      asset,
      value,
      gain,
      pct: paid > 0 ? (gain / paid) * 100 : null,
      weight: weight.get(asset.id) ?? 0,
      need: Math.max(0, (cost / value - 1) * 100),
    }))
    .toSorted((a, b) => b.value - a.value)
}

const BODIES = { list: TodayList, scatter: TodayScatter, map: TodayMap }
const ORDER = Object.keys(VIEWS) as View[]

// Cada visita abre la vista que sigue a la que quedó a la vista la última vez.
function useRotatingView(shown: boolean) {
  const [view, setView] = useState<View>(
    () => ORDER.find((v) => v === localStorage.getItem(NEXT_VIEW)) ?? "list",
  )
  useEffect(() => {
    if (shown) localStorage.setItem(NEXT_VIEW, ORDER[(ORDER.indexOf(view) + 1) % ORDER.length])
  }, [shown, view])
  return [view, setView] as const
}

function Summary({
  holdings,
  total,
  excluded,
}: Pick<Portfolio, "holdings" | "total" | "excluded">) {
  const [first] = useCurrency()
  const rows = rowsOf(holdings, first)
  const [view, setView] = useRotatingView(rows.length > 0)
  const Body = BODIES[view]
  // Sin precios no se sabe cuánto vale nada: se lista lo que se tiene.
  const unpriced = total.value ? [] : holdings.filter(held)

  return (
    // Por el ancho de la sección y no el de la ventana: el panel del Agente la angosta.
    <Card className="gap-4 p-6 max-md:p-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Totals total={total} excluded={excluded} />
        {rows.length > 0 && (
          <ToggleGroup
            type="single"
            value={view}
            onValueChange={(next) => next && setView(next as View)}
            onKeyDown={keepKeys}
            aria-label="Vista"
            className="gap-1 rounded-pill bg-background p-1"
          >
            {Object.entries(VIEWS).map(([key, title]) => (
              <ToggleGroupItem key={key} value={key} className="h-7 px-3">
                {title}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
      </div>
      {rows.length > 0 && (
        <div className="h-56 max-md:h-72">
          <Body rows={rows} />
        </div>
      )}
      {unpriced.length > 0 && <Unpriced holdings={unpriced} />}
      <Breakdown total={total} />
    </Card>
  )
}

// Cuánto vale y cuánto se ganó. Sin precios no hay ni totales ni ceros.
function Totals({ total, excluded }: Pick<Portfolio, "total" | "excluded">) {
  const { total: gain, value, bought, open } = total
  const [first, second] = useCurrency()
  if (!gain) return null
  // Sin nada en la mano el valor es cero por definición: no se muestra.
  const worth = open ? value : null

  return (
    <div
      role="group"
      aria-label="Total"
      className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2"
    >
      {worth && (
        <dl>
          <dt className="sr-only">Valor</dt>
          <dd
            className={cn(
              "font-mono font-light tracking-tighter break-all tabular-nums",
              // Un monto largo baja de tamaño en vez de partirse en dos.
              money(worth[first], first).length > 10
                ? "text-3xl max-md:text-2xl"
                : "text-4xl max-md:text-3xl",
            )}
          >
            {money(worth[first], first)}
          </dd>
          <dd className="mono-dim text-xs">{money(worth[second], second)}</dd>
        </dl>
      )}
      <dl className={cn(worth && "border-l pl-5 max-md:border-l-0 max-md:pl-0")}>
        <dt className="sr-only">Ganancia</dt>
        <dd
          className={cn(
            "font-mono font-medium tracking-tight break-all tabular-nums",
            worth ? "text-lg" : "text-3xl",
            tone(gain[first]),
          )}
        >
          {signed(gain[first], first)}
          {bought[first] > 0 && (
            <span className="ml-2 text-sm">{percent(gain[first], bought[first])}</span>
          )}
        </dd>
        <dd className="mono-dim text-xs">{signed(gain[second], second)}</dd>
      </dl>
      <Excluded names={excluded} />
    </div>
  )
}

const cents = (n: number) => Math.round(n * 100) / 100

// Las líneas suman la ganancia, en la moneda principal. Lo que hizo el dólar sólo existe en pesos.
function Breakdown({ total }: Pick<Portfolio, "total">) {
  const { unrealized, realized, dividends, total: gain } = total
  const [first] = useCurrency()
  if (!unrealized || !gain) return null
  const all: [string, number][] =
    first === "usd"
      ? [
          ["Sin vender", unrealized.usd],
          ["Vendido", realized.usd],
          ["Dividendos", dividends.usd],
        ]
      : [
          ["Activo sin vender", unrealized.asset],
          ["Dólar sin vender", unrealized.dollar],
          ["Vendido", realized.cop],
          ["Dividendos", dividends.cop],
        ]
  // Menos de un centavo no es una cifra.
  const lines = all.filter(([, n]) => Math.abs(n) >= 0.005)
  // En pesos las partes ya vienen enteras. En dólares, redondeadas una por una pueden no dar el total
  // que se ve: la diferencia va a la primera línea.
  if (first === "usd" && lines.length > 0) {
    const rest = lines.slice(1).reduce((sum, [, n]) => sum + cents(n), 0)
    lines[0] = [lines[0][0], cents(cents(gain.usd) - rest)]
  }

  return (
    <div role="group" aria-label="Desglose">
      <dl className="flex flex-wrap gap-x-10 gap-y-3 border-t pt-4">
        {lines.map(([title, n]) => (
          <div key={title}>
            <dt className="text-xs text-muted-foreground">{title}</dt>
            <dd className="font-mono text-sm tabular-nums">{signed(n, first)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function Unpriced({ holdings }: { holdings: Holding[] }) {
  // Dos filas de cuatro, como la lista con precios.
  const rest = holdings.length - 8
  return (
    <ul className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
      {holdings.slice(0, 8).map(({ asset, position: p }) => (
        <li key={asset.id} className="min-w-0">
          <Link to={route.investments(asset.id)} className={cn(ROW, FOCUS)}>
            <span className="truncate text-sm font-medium" title={asset.name}>
              {asset.name}
            </span>
            {p.incomplete ? (
              <span className="truncate text-xs text-destructive">Historial incompleto</span>
            ) : (
              <span className="mono-dim truncate text-xs">{heldText(p)}</span>
            )}
          </Link>
        </li>
      ))}
      {rest > 0 && (
        <li className="col-span-full">
          <Link
            to={ROUTES.investments}
            className={cn(ROW, "items-center text-xs text-muted-foreground", FOCUS)}
          >
            +{rest} más
          </Link>
        </li>
      )}
    </ul>
  )
}
