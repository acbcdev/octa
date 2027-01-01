import { useState } from "react"
import { ChevronRight } from "lucide-react"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { cn } from "@/core/lib/utils"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import { AssetLogo } from "@/investments/asset-logo"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import { useCurrency } from "@/investments/currency"
import { MarketButton } from "@/investments/market-view"
import { heldText, money, percent, signed, tone } from "@/investments/format"
import {
  held as isHeld,
  type Broker,
  type Holding,
  type Portfolio,
  type Total,
} from "@/investments/portfolio"
import type { Gain } from "@/investments/position"
import { VerdictTag } from "@/investments/valuation-view"

export const ALL = "todo"
export const MARKET = "mercado"

export const FOCUS = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
const SELECTED = "aria-[current=true]:bg-card aria-[current=true]:shadow-card"
// Barras monocromas: lo que vino del Activo y lo que vino del dólar (ADR 0023).
const FILL = { asset: "bg-foreground", dollar: "bg-muted-foreground" }
const PARTS = { asset: "Por el precio", dollar: "Por el dólar" }
const GRID = "grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-2"
// Por el ancho de la lista, no el de la ventana: en columna o en pantallas angostas la barra va abajo.
const WIDE = "@lg:grid-cols-[13rem_1fr_9.5rem]"
// Un tono por broker en la barra de reparto; del cuarto en adelante se repite el último.
const SHADES = ["bg-foreground", "bg-foreground/60", "bg-foreground/35", "bg-foreground/15"]
const shade = (i: number) => SHADES[Math.min(i, SHADES.length - 1)]
const UNDER = "order-last col-span-2 @lg:order-none @lg:col-span-1"

// La lista: el total y su reparto por broker (que filtra), una fila por Activo con su ganancia en barras, y lo que se sigue sin comprar.
// `compact` = columna angosta junto al detalle, que ya muestra las cifras del total.
export function Overview({
  portfolio: { holdings: all, brokers, watched, total, excluded },
  selected,
  compact,
  onSelect,
}: {
  portfolio: Portfolio
  selected: string | null
  compact: boolean
  onSelect: (id: string) => void
}) {
  const [first] = useCurrency()
  const [brokerName, setBroker] = useState<string | null>(null)
  // Con un solo broker no hay reparto que mostrar ni nada que filtrar.
  const split = brokers.length > 1
  const broker = split ? brokers.find((b) => b.name === brokerName) : undefined
  const holdings = broker?.holdings ?? all
  const where = (id: string) =>
    brokers
      .filter((b) => b.holdings.some((h) => h.asset.id === id && isHeld(h)))
      .map((b) => b.name)
      .join(", ")
  // Lo que se tiene primero, y adentro por ganancia en la moneda principal; sin ganancia, al final.
  const gainOf = ({ position: p }: Holding) =>
    (p.incomplete ? null : p.total?.[first]) ?? Number.MIN_SAFE_INTEGER
  const sorted = holdings.toSorted(
    (a, b) => Number(isHeld(b)) - Number(isHeld(a)) || gainOf(b) - gainOf(a),
  )
  // El dominio cubre las dos pilas, así el cero queda donde los datos lo piden.
  const sides = holdings.flatMap(({ position: p }) =>
    !p.incomplete && p.total ? [extent(p.total)] : [],
  )
  const lo = Math.min(0, ...sides.map((x) => x[0]))
  const hi = Math.max(1, ...sides.map((x) => x[1]))

  const open = sorted.filter(isHeld)
  const sold = sorted.filter((h) => !isHeld(h))
  // Hasta que se elija una pestaña, la que tiene la fila seleccionada o algo que mostrar.
  const [picked, setPicked] = useState<"open" | "sold" | null>(null)
  const view = !sold.length
    ? "open"
    : (picked ?? (sold.some((h) => h.asset.id === selected) || !open.length ? "sold" : "open"))
  const order = [
    MARKET,
    ALL,
    ...(view === "open" ? open : sold).map((h) => h.asset.id),
    ...(broker ? [] : watched.map((a) => a.id)),
  ]
  const step = (by: number) => {
    const next = order[order.indexOf(selected ?? ALL) + by]
    if (next) onSelect(next)
  }
  // Sólo con el detalle al lado. Las flechas sobre un grupo de botones son suyas (preventDefault).
  const stepOptions = {
    enabled: compact,
    preventDefault: true,
    ignoreEventWhen: (e: KeyboardEvent) => e.defaultPrevented,
  }
  useSafeHotkeys("j,right", () => step(1), stepOptions)
  useSafeHotkeys("k,left", () => step(-1), stepOptions)
  const rows = (list: Holding[]) => (
    <ul className="-mx-3 flex flex-col gap-0.5 @lg:gap-1.5">
      {list.map((holding) => (
        <li key={holding.asset.id}>
          <BarRow
            holding={holding}
            where={split && !broker ? where(holding.asset.id) : ""}
            lo={lo}
            hi={hi}
            bars={sides.length > 0}
            active={selected === holding.asset.id}
            onSelect={() => onSelect(holding.asset.id)}
          />
        </li>
      ))}
    </ul>
  )

  return (
    <nav aria-label="Activos" className="@container">
      <MarketButton
        active={selected === MARKET}
        compact={compact}
        onSelect={() => onSelect(MARKET)}
      />
      <button
        type="button"
        aria-current={(selected === ALL && !broker) || undefined}
        onClick={() => {
          setBroker(null)
          onSelect(ALL)
        }}
        className={cn(
          "-mx-3 flex w-[calc(100%+1.5rem)] cursor-pointer items-start justify-between gap-2 rounded-xl bg-card p-4 text-left shadow-card hover:bg-muted/60 active:bg-muted aria-[current=true]:ring-1 aria-[current=true]:ring-border",
          FOCUS,
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="font-medium">Todo</span>
          {/* Con "Todo" abierto al lado, el detalle ya nombra lo que queda afuera. */}
          <Headline total={total} excluded={compact && selected === ALL ? [] : excluded} />
          {split && <Shares brokers={brokers} picked={broker?.name} />}
        </span>
        {!compact && <ChevronRight className="text-muted-foreground" />}
      </button>

      {split && (
        <Brokers
          brokers={brokers}
          picked={broker?.name}
          onPick={(name) => setBroker(name === broker?.name ? null : name)}
        />
      )}
      <Breakdown total={broker?.total ?? total} />

      {sold.length > 0 && (
        <ToggleGroup
          type="single"
          value={view}
          onValueChange={(v) => (v === "open" || v === "sold") && setPicked(v)}
          aria-label="Posiciones"
          className="mb-3 -ml-2.5 bg-transparent px-0 shadow-none ring-0"
        >
          <ToggleGroupItem value="open">Activas</ToggleGroupItem>
          <ToggleGroupItem value="sold">Vendidas</ToggleGroupItem>
        </ToggleGroup>
      )}
      {rows(view === "open" ? open : sold)}

      {!broker && watched.length > 0 && (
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

// Lo que vale hoy lo que se tiene, y debajo cuánto se ganó. Sin nada en la mano el valor es cero por
// definición: la ganancia pasa a ser la cifra principal.
function Headline({ total, excluded }: { total: Total; excluded: string[] }) {
  const [first] = useCurrency()
  const gain = total.total
  if (!gain) return null
  const value = total.open ? total.value : null
  // Sized by the column so the figure never splits across lines (about 15 mono characters fit).
  const big =
    "block font-mono text-[length:min(var(--text-4xl),11cqw)] leading-tight font-semibold tracking-tight whitespace-nowrap"
  return (
    <>
      <span className="@container mt-2 block">
        {value ? (
          <span className={big}>{money(value[first], first)}</span>
        ) : (
          <span className={cn(big, tone(gain[first]))}>{signed(gain[first], first)}</span>
        )}
      </span>
      <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-sm text-muted-foreground">
        {/* En pesos, la ganancia ya es la suma de abajo: acá va la de dólares. */}
        {(value || first === "cop") && (
          <span className={tone(gain.usd)}>{signed(gain.usd, "usd")}</span>
        )}
        {total.bought[first] > 0 && <span>{percent(gain[first], total.bought[first])}</span>}
        <Excluded names={excluded} />
      </span>
    </>
  )
}

const shareOf = (brokers: Broker[], broker: Broker) => {
  const all = brokers.reduce((sum, b) => sum + (b.total.value?.cop ?? 0), 0)
  return all > 0 ? ((broker.total.value?.cop ?? 0) / all) * 100 : 0
}

function Shares({ brokers, picked }: { brokers: Broker[]; picked: string | undefined }) {
  return (
    <span className="mt-4 flex h-2 gap-0.5" aria-hidden>
      {brokers.map((b, i) => (
        <span
          key={b.name}
          className={cn("rounded-xs", shade(i), picked && picked !== b.name && "opacity-20")}
          style={{ width: `${shareOf(brokers, b)}%`, minWidth: 4 }}
        />
      ))}
    </span>
  )
}

function Brokers({
  brokers,
  picked,
  onPick,
}: {
  brokers: Broker[]
  picked: string | undefined
  onPick: (name: string) => void
}) {
  const [first] = useCurrency()
  return (
    <ul aria-label="Brokers" className="-mx-3 mt-2 grid grid-cols-3 gap-1">
      {brokers.map((b, i) => {
        const share = shareOf(brokers, b)
        return (
          <li key={b.name} className="min-w-0">
            <button
              type="button"
              aria-pressed={picked === b.name}
              onClick={() => onPick(b.name)}
              className={cn(
                "w-full cursor-pointer rounded-lg px-3 py-2 text-left hover:bg-muted/60 active:bg-muted aria-pressed:bg-muted",
                FOCUS,
              )}
            >
              <span className="flex items-center gap-2 text-sm">
                <span className={cn("size-2.5 shrink-0 rounded-xs", shade(i))} />
                <span className="truncate">{b.name}</span>
                <span className="mono-dim ml-auto">
                  {share > 0 && share < 1 ? "<1%" : `${Math.round(share)}%`}
                </span>
              </span>
              {b.total.value && (
                <span className="mt-1 block truncate font-mono text-sm font-semibold">
                  {money(b.total.value[first], first)}
                </span>
              )}
              {b.total.total && (
                <span className={cn("block font-mono text-xs", tone(b.total.total[first]))}>
                  {signed(b.total.total[first], first)}
                </span>
              )}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

// La ganancia en pesos como una suma. Sus cuadros son también la leyenda de las barras.
function Breakdown({ total: { total } }: { total: Total }) {
  if (!total) return null
  return (
    <dl className="my-6 grid grid-cols-[1fr_auto] gap-y-1 text-sm">
      {(["asset", "dollar"] as const).map((part) => (
        <div key={part} className="contents">
          <dt className="flex items-center gap-2 text-muted-foreground">
            <span className={cn("size-2.5 rounded-xs", FILL[part])} />
            {PARTS[part]}
          </dt>
          <dd className="text-right font-mono">{signed(total[part], "cop")}</dd>
        </div>
      ))}
      <dt className="mt-1 border-t pt-2 font-medium">En pesos</dt>
      <dd className={cn("mt-1 border-t pt-2 text-right font-mono", tone(total.cop))}>
        {signed(total.cop, "cop")}
      </dd>
    </dl>
  )
}

export function Excluded({ names }: { names: string[] }) {
  if (names.length === 0) return null
  return <span className="font-sans text-xs text-muted-foreground">sin {names.join(", ")}</span>
}

// Las dos partes se apilan hacia afuera si tienen el mismo signo, y a cada lado del cero si no.
const extent = (g: Gain): [number, number] => [
  Math.min(0, g.asset) + Math.min(0, g.dollar),
  Math.max(0, g.asset) + Math.max(0, g.dollar),
]

function BarRow({
  holding: { asset, position: p },
  where,
  lo,
  hi,
  bars,
  active,
  onSelect,
}: {
  holding: Holding
  // En qué brokers está; vacío si no hace falta decirlo.
  where: string
  lo: number
  hi: number
  // Sin ninguna ganancia conocida no se reserva el renglón de las barras.
  bars: boolean
  active: boolean
  onSelect: () => void
}) {
  const [first, second] = useCurrency()
  const gain = p.incomplete ? null : p.total
  const held = p.incomplete ? null : heldText(p)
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
        "w-full cursor-pointer gap-y-1 rounded-lg px-3 py-3 text-left @lg:gap-y-2 @lg:py-3 hover:bg-muted/60 active:bg-muted",
        SELECTED,
        FOCUS,
      )}
    >
      <span className="flex min-w-0 items-center gap-3">
        <AssetLogo symbol={asset.symbol} kind={asset.kind} className="size-11" />
        <span className="min-w-0">
          <span className="flex items-baseline gap-2">
            <span className="truncate text-lg font-medium">{asset.name}</span>
            <VerdictTag asset={asset} />
          </span>
          {held && (
            <span className="mono-dim mt-1 block truncate text-sm">
              {held}
              {where && ` · ${where}`}
            </span>
          )}
        </span>
      </span>
      <span className={cn("relative", UNDER, bars ? "h-1.5 @lg:h-3" : "hidden @lg:block")}>
        {gain && (
          <>
            {segment(0, gain.asset, FILL.asset)}
            {segment(
              Math.sign(gain.asset) === Math.sign(gain.dollar) ? gain.asset : 0,
              gain.dollar,
              FILL.dollar,
            )}
            <span
              className="absolute -inset-y-0.5 w-px @lg:-inset-y-2 bg-muted-foreground"
              style={{ left: `${x(0)}%` }}
            />
          </>
        )}
      </span>
      <span className="text-right font-mono text-sm">
        {p.incomplete && <span className="font-sans text-destructive">Historial incompleto</span>}
        {gain && (
          <>
            <span className={cn("block text-base", tone(gain[first]))}>
              {signed(gain[first], first)}
            </span>
            <span className="mt-1 block text-muted-foreground">{signed(gain[second], second)}</span>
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
          <span>{PARTS.asset}</span>
          <span className="text-right font-mono">{signed(gain.asset, "cop")}</span>
          <span>{PARTS.dollar}</span>
          <span className="text-right font-mono">{signed(gain.dollar, "cop")}</span>
          {held && p.value && (
            <>
              <span>Valor</span>
              <span className="text-right font-mono">{money(p.value[first], first)}</span>
            </>
          )}
        </span>
      </TooltipContent>
    </Tooltip>
  )
}
