import { useCurrency } from "@/investments/currency"
import { useId } from "react"
import { Link } from "react-router-dom"
import { route, ROUTES } from "@/routes"
import { CircleAlert, RotateCw } from "lucide-react"
import { forceLoading, useSaveSample } from "@/core/lib/sample"
import { cn } from "@/core/lib/utils"
import { store } from "@/core/store"
import { Button } from "@/core/ui/button"
import { Card } from "@/core/ui/card"
import {
  heldText,
  money,
  percent,
  pricesAt,
  share,
  shortDay,
  signed,
  tone,
} from "@/investments/format"
import { useInvestments } from "@/investments/investments.api"
import { useMarket } from "@/investments/market.api"
import { Excluded, FOCUS } from "@/investments/overview"
import { held, type Holding, type Portfolio } from "@/investments/portfolio"
import { InvestmentsSkeleton } from "@/shell/skeletons"

const TOP = 5
// Una sola tinta, más clara cuanto más chica la parte; la última es la de "N más" (ADR 0023).
const INK = [92, 70, 52, 38, 28, 20].map((p) => ({
  background: `color-mix(in oklab, var(--foreground) ${p}%, var(--card))`,
}))
const ROW = "flex min-h-11 items-center gap-3 rounded-lg px-3 hover:bg-muted active:bg-track"

// La sección de Inversiones en Hoy: cuánto se ganó y dónde está la plata.
export function InvestmentsToday() {
  // El modo local no tiene Inversiones.
  return store.mode === "local" ? null : <Section />
}

function Section() {
  const headingId = useId()
  const { data } = useInvestments()
  const market = useMarket()
  useSaveSample(!!data, { investments: data?.holdings.length ?? 0 })
  if (!data || forceLoading()) return <InvestmentsSkeleton />
  if (data.holdings.length === 0) return null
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
      {/* Por el ancho de la sección y no el de la ventana: el panel del Agente la angosta. */}
      <Card className="grid gap-x-12 gap-y-6 p-6 max-md:p-4 @3xl:grid-cols-[17rem_minmax(0,1fr)]">
        <Totals total={total} excluded={excluded} />
        <Allocation holdings={holdings} whole={total.value?.cop ?? 0} />
      </Card>
    </section>
  )
}

// La cuenta: las líneas suman la ganancia de arriba. Sin precios no hay ni totales ni ceros.
function Totals({ total, excluded }: Pick<Portfolio, "total" | "excluded">) {
  const { total: gain, unrealized, value, realized, dividends, bought, open } = total
  const [first, second] = useCurrency()
  if (!gain || !unrealized) return null
  const lines = [
    ["Activo sin vender", unrealized.asset],
    ["Dólar sin vender", unrealized.dollar],
    ["Vendido", realized.cop],
    ["Dividendos", dividends.cop],
  ] as const

  return (
    <div role="group" aria-label="Total" className="flex flex-col">
      <dl>
        <dt className="sr-only">Ganancia</dt>
        {/* La misma letra que el total de la pantalla Inversiones. */}
        <dd
          className={cn(
            "font-mono text-2xl font-semibold tracking-tight whitespace-nowrap",
            tone(gain[first]),
          )}
        >
          {signed(gain[first], first)}
        </dd>
      </dl>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 font-mono text-muted-foreground">
        <span>{signed(gain[second], second)}</span>
        {bought[first] > 0 && <span>{percent(gain[first], bought[first])}</span>}
        <Excluded names={excluded} />
      </p>
      <dl className="mt-6">
        {lines
          .filter(([, n]) => n !== 0)
          .map(([title, n]) => (
            <div key={title} className="flex h-8 items-center justify-between gap-3">
              <dt className="text-muted-foreground">{title}</dt>
              <dd className="font-mono text-xs">{signed(n, "cop")}</dd>
            </div>
          ))}
      </dl>
      {/* Sin nada en la mano el valor es cero por definición: no se muestra. */}
      {open && value && (
        <dl className="mt-auto flex items-baseline justify-between gap-3 border-t pt-4">
          <dt className="font-medium">Valor</dt>
          <dd className="text-right font-mono">
            <span className="block whitespace-nowrap">{money(value[first], first)}</span>
            <span className="mono-dim mt-1 block">{money(value[second], second)}</span>
          </dd>
        </dl>
      )}
    </div>
  )
}

const worth = ({ position: p }: Holding) => (p.incomplete ? 0 : (p.value?.cop ?? 0))

// Dónde está la plata: la barra y los Activos de mayor valor. `whole` = valor total en COP; en cero
// no se sabe cuánto vale nada, y se lista lo que se tiene como viene: lo que más costó primero.
function Allocation({ holdings, whole }: { holdings: Holding[]; whole: number }) {
  const listed = whole
    ? holdings.filter((h) => worth(h) > 0).toSorted((a, b) => worth(b) - worth(a))
    : holdings.filter(held)
  if (listed.length === 0) return null
  const shown = listed.slice(0, TOP)
  const rest = listed.slice(TOP)
  const restWorth = rest.reduce((n, h) => n + worth(h), 0)
  const parts = [...shown.map(worth), ...(rest.length ? [restWorth] : [])]

  return (
    // Sin totales al lado, la lista ocupa toda la card.
    <div className={cn("min-w-0", !whole && "@3xl:col-span-2")}>
      {whole > 0 && (
        <div aria-hidden data-slot="allocation" className="mb-4 flex h-3 gap-0.5">
          {parts.map((part, i) => (
            <span
              key={i}
              className="min-w-0.5 rounded-xs"
              style={{ ...INK[i], flexGrow: part / whole, flexBasis: 0 }}
            />
          ))}
        </div>
      )}
      <ul className="-mx-3">
        {shown.map((holding, i) => (
          <li key={holding.asset.id}>
            <AssetRow holding={holding} ink={INK[i]} whole={whole} />
          </li>
        ))}
        {rest.length > 0 && (
          <li>
            <Link to={ROUTES.investments} className={cn(ROW, "text-muted-foreground", FOCUS)}>
              {whole > 0 && <Swatch ink={INK[TOP]} />}
              <span className="flex-1">{rest.length} más</span>
              {whole > 0 && <span className="font-mono text-xs">{share(restWorth, whole)}</span>}
            </Link>
          </li>
        )}
      </ul>
    </div>
  )
}

type Ink = (typeof INK)[number]

const Swatch = ({ ink }: { ink: Ink }) => (
  <span aria-hidden className="size-2.5 shrink-0 rounded-xs" style={ink} />
)

function AssetRow({
  holding: { asset, position: p },
  ink,
  whole,
}: {
  holding: Holding
  ink: Ink
  whole: number
}) {
  const [first] = useCurrency()
  const own = p.incomplete ? null : p
  return (
    <Link to={route.investments(asset.id)} className={cn(ROW, FOCUS)}>
      {whole > 0 && <Swatch ink={ink} />}
      <span className="min-w-0 flex-1 truncate font-medium">{asset.name}</span>
      {!whole && own && <span className="mono-dim">{heldText(own)}</span>}
      {!whole && !own && <span className="text-xs text-destructive">Historial incompleto</span>}
      {own?.value && own.total && (
        <>
          <span className="font-mono text-xs text-muted-foreground max-md:hidden">
            {money(own.value[first], first)}
          </span>
          <span
            className={cn(
              "min-w-28 text-right font-mono text-xs whitespace-nowrap",
              tone(own.total[first]),
            )}
          >
            {signed(own.total[first], first)}
          </span>
          <span className="w-12 text-right font-mono text-xs">{share(own.value.cop, whole)}</span>
        </>
      )}
    </Link>
  )
}
