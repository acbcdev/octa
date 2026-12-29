import { ChevronRight } from "lucide-react"
import { cn } from "@/core/lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import { heldText, money, percent, signed, tone } from "@/investments/format"
import type { Holding, Portfolio, Total } from "@/investments/portfolio"
import type { Gain } from "@/investments/position"
import { VerdictTag } from "@/investments/valuation-view"

export const ALL = "todo"

export const FOCUS = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
const SELECTED = "aria-[current=true]:bg-card aria-[current=true]:shadow-card"
// Barras monocromas: lo que vino del Activo y lo que vino del dólar (ADR 0023).
const FILL = { asset: "bg-foreground", dollar: "bg-muted-foreground" }
const GRID = "grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-2"
// Por el ancho de la lista, no el de la ventana: en columna o en pantallas angostas la barra va abajo.
const WIDE = "@lg:grid-cols-[13rem_1fr_9.5rem]"
const UNDER = "order-last col-span-2 @lg:order-none @lg:col-span-1"

// La lista: el total, una fila por Activo con su ganancia en barras, y lo que se sigue sin comprar.
// `compact` = columna angosta junto al detalle, que ya muestra las cifras del total.
export function Overview({
  portfolio: { holdings, watched, total, excluded },
  selected,
  compact,
  onSelect,
}: {
  portfolio: Portfolio
  selected: string | null
  compact: boolean
  onSelect: (id: string) => void
}) {
  // El dominio cubre las dos pilas, así el cero queda donde los datos lo piden.
  const sides = holdings.flatMap(({ position: p }) =>
    !p.incomplete && p.total ? [extent(p.total)] : [],
  )
  const lo = Math.min(0, ...sides.map((x) => x[0]))
  const hi = Math.max(1, ...sides.map((x) => x[1]))

  return (
    <nav aria-label="Activos" className="@container">
      <button
        type="button"
        aria-current={selected === ALL || undefined}
        onClick={() => onSelect(ALL)}
        className={cn(
          "-mx-3 mb-4 flex w-[calc(100%+1.5rem)] cursor-pointer items-center justify-between rounded-lg px-3 py-3 text-left hover:bg-muted/60 active:bg-muted",
          SELECTED,
          FOCUS,
        )}
      >
        <span>
          <span className="font-medium">Todo</span>
          {/* Con "Todo" abierto al lado, el detalle ya nombra lo que queda afuera. */}
          <Headline total={total} excluded={compact && selected === ALL ? [] : excluded} />
        </span>
        {!compact && <ChevronRight className="text-muted-foreground" />}
      </button>

      {sides.length > 0 && (
        <dl
          className={cn("flex flex-wrap gap-x-10 gap-y-4 text-sm", compact ? "mb-4" : "mt-6 mb-10")}
        >
          {/* Junto al detalle las cifras ya están ahí: esto es sólo la leyenda de las barras. */}
          <Stat
            title="Del activo"
            swatch={FILL.asset}
            value={!compact && total.total ? signed(total.total.asset, "cop") : null}
          />
          <Stat
            title="Del dólar"
            swatch={FILL.dollar}
            value={!compact && total.total ? signed(total.total.dollar, "cop") : null}
          />
          {!compact && total.open && total.value && (
            <Stat title="Valor" value={money(total.value.cop, "cop")} />
          )}
        </dl>
      )}

      <ul className="-mx-3 flex flex-col gap-1.5">
        {holdings.map((holding) => (
          <li key={holding.asset.id}>
            <BarRow
              holding={holding}
              lo={lo}
              hi={hi}
              bars={sides.length > 0}
              active={selected === holding.asset.id}
              onSelect={() => onSelect(holding.asset.id)}
            />
          </li>
        ))}
      </ul>

      {watched.length > 0 && (
        <section aria-labelledby="investments-watched" className={cn(holdings.length && "mt-10")}>
          <h2 id="investments-watched" className="mb-3 text-sm text-muted-foreground">
            Sin comprar
          </h2>
          <ul className="flex flex-wrap gap-2">
            {watched.map((asset) => (
              <li key={asset.id} className="max-w-full">
                <button
                  type="button"
                  aria-current={selected === asset.id || undefined}
                  onClick={() => onSelect(asset.id)}
                  className={cn(
                    "chip flex max-w-full cursor-pointer items-center gap-2 px-4 text-sm hover:bg-muted active:bg-track aria-[current=true]:bg-muted aria-[current=true]:font-medium max-md:h-11",
                    FOCUS,
                  )}
                >
                  <span className="truncate">{asset.name}</span>
                  <VerdictTag asset={asset} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </nav>
  )
}

function Headline({ total, excluded }: { total: Total; excluded: string[] }) {
  const gain = total.total
  if (!gain) return null
  return (
    <>
      <span
        className={cn("mt-1 block font-mono text-2xl font-semibold tracking-tight", tone(gain.cop))}
      >
        {signed(gain.cop, "cop")}
      </span>
      <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-sm text-muted-foreground">
        <span>{signed(gain.usd, "usd")}</span>
        {total.bought.cop > 0 && <span>{percent(gain.cop, total.bought.cop)}</span>}
        <Excluded names={excluded} />
      </span>
    </>
  )
}

export function Excluded({ names }: { names: string[] }) {
  if (names.length === 0) return null
  return <span className="font-sans text-xs text-muted-foreground">sin {names.join(", ")}</span>
}

function Stat({ title, value, swatch }: { title: string; value: string | null; swatch?: string }) {
  return (
    <div>
      <dt className="flex items-center gap-2 text-muted-foreground">
        {swatch && <span className={cn("size-2.5 rounded-xs", swatch)} />}
        {title}
      </dt>
      {value && <dd className="mt-1 font-mono">{value}</dd>}
    </div>
  )
}

// Las dos partes se apilan hacia afuera si tienen el mismo signo, y a cada lado del cero si no.
const extent = (g: Gain): [number, number] => [
  Math.min(0, g.asset) + Math.min(0, g.dollar),
  Math.max(0, g.asset) + Math.max(0, g.dollar),
]

function BarRow({
  holding: { asset, operations, position: p },
  lo,
  hi,
  bars,
  active,
  onSelect,
}: {
  holding: Holding
  lo: number
  hi: number
  // Sin ninguna ganancia conocida no se reserva el renglón de las barras.
  bars: boolean
  active: boolean
  onSelect: () => void
}) {
  const gain = p.incomplete ? null : p.total
  const held = p.incomplete ? null : heldText(p)
  const sold = !p.incomplete && !held && operations.some((op) => op.type === "sell")
  const x = (n: number) => ((n - lo) / (hi - lo)) * 100
  const segment = (from: number, size: number, fill: string) =>
    Math.abs(size) >= 1 && (
      <span
        className={cn("absolute inset-y-0 rounded-xs", fill)}
        style={{
          left: `${x(Math.min(from, from + size))}%`,
          width: `max(2px, calc(${(Math.abs(size) / (hi - lo)) * 100}% - ${from ? 2 : 0}px))`,
          marginLeft: from && size > 0 ? 2 : 0,
        }}
      />
    )

  const row = (
    <button
      type="button"
      aria-current={active || undefined}
      onClick={onSelect}
      className={cn(
        GRID,
        WIDE,
        "w-full cursor-pointer rounded-lg px-3 py-3 text-left hover:bg-muted/60 active:bg-muted",
        SELECTED,
        FOCUS,
      )}
    >
      <span className="min-w-0">
        <span className="flex items-baseline gap-2">
          <span className="truncate font-medium">{asset.name}</span>
          <VerdictTag asset={asset} />
        </span>
        {held && <span className="mono-dim mt-1 block truncate">{held}</span>}
        {sold && <span className="mt-1 block text-xs text-muted-foreground">Vendido</span>}
      </span>
      <span className={cn("relative", UNDER, bars ? "h-3" : "hidden @lg:block")}>
        {gain && (
          <>
            {segment(0, gain.asset, FILL.asset)}
            {segment(
              Math.sign(gain.asset) === Math.sign(gain.dollar) ? gain.asset : 0,
              gain.dollar,
              FILL.dollar,
            )}
            <span
              className="absolute -inset-y-2 w-px bg-muted-foreground"
              style={{ left: `${x(0)}%` }}
            />
          </>
        )}
      </span>
      <span className="text-right font-mono text-xs">
        {p.incomplete && <span className="font-sans text-destructive">Historial incompleto</span>}
        {gain && (
          <>
            <span className={cn("block text-sm", tone(gain.cop))}>{signed(gain.cop, "cop")}</span>
            <span className="mt-1 block text-muted-foreground">{signed(gain.usd, "usd")}</span>
          </>
        )}
      </span>
    </button>
  )
  if (!gain || p.incomplete) return row

  // Al costado y sin poder pasar el mouse por encima: si no, tapa la fila vecina y se queda con los
  // números de la anterior.
  return (
    <Tooltip disableHoverableContent>
      <TooltipTrigger asChild>{row}</TooltipTrigger>
      <TooltipContent side="right" className="pointer-events-none">
        <span className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1">
          <span>Del activo</span>
          <span className="text-right font-mono">{signed(gain.asset, "cop")}</span>
          <span>Del dólar</span>
          <span className="text-right font-mono">{signed(gain.dollar, "cop")}</span>
          {held && p.value && (
            <>
              <span>Valor</span>
              <span className="text-right font-mono">{money(p.value.cop, "cop")}</span>
            </>
          )}
        </span>
      </TooltipContent>
    </Tooltip>
  )
}
