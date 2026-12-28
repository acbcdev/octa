// Chart-led: where the gain came from. One shared zero axis; side = sign, fill = origin.
import { useState } from "react"
import { ChevronRight, Plus } from "lucide-react"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogHeader, DrialogTitle } from "@/core/ui/drialog"
import { Skeleton } from "@/core/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import {
  money,
  pct,
  qtyText,
  signed,
  tone,
  useBook,
  type Book,
  type Gain,
  type Position,
  type Row,
  type State,
} from "./data"
import { AddAsset, FOCUS, Header, Missing, Operations, Verdict } from "./shared"

const FILL = { asset: "bg-foreground", fx: "bg-muted-foreground" }
const GRID = "grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-2"
const WIDE = "md:grid-cols-[13rem_1fr_9.5rem]"
const UNDER = "max-md:order-last max-md:col-span-2"

export const ALL = "*"

export function Overview({
  book,
  onOpen,
  onAll,
  onAdd,
  compact,
  selected,
}: {
  book: Book
  onOpen: (symbol: string) => void
  // With it the total is one more thing to select.
  onAll?: () => void
  onAdd: () => void
  compact?: boolean
  selected?: string | null
}) {
  const { pos, missing } = book.total
  const mine = book.rows
    .filter((r) => !r.tracked)
    .toSorted((a, b) => (b.pos.gain?.cop ?? -Infinity) - (a.pos.gain?.cop ?? -Infinity))
  const tracked = book.rows.filter((r) => r.tracked)

  // Domain covers both stacked sides, so zero sits where the data needs it.
  const sides = mine.flatMap((r) => (r.pos.gain ? [extent(r.pos.gain)] : []))
  const lo = Math.min(0, ...sides.map((x) => x[0]))
  const hi = Math.max(1, ...sides.map((x) => x[1]))
  return (
    <>
      {book.loading ? (
        <div>
          <Skeleton className="h-12 w-72 max-w-full" />
          <Skeleton className="mt-3 h-5 w-56" />
          <div className="mt-12 flex flex-col gap-2">
            {[70, 45, 40, 20, 15, 30].map((w, i) => (
              <div key={i} className={cn(GRID, !compact && WIDE, "py-3")}>
                <Skeleton className="h-9 w-32" />
                <Skeleton
                  className={cn("h-3", compact ? "order-last col-span-2" : UNDER)}
                  style={{ width: `${w}%` }}
                />
                <Skeleton className="h-9 w-24 justify-self-end" />
              </div>
            ))}
          </div>
        </div>
      ) : book.rows.length === 0 ? (
        <div className="flex flex-col items-start gap-8 pt-8">
          <p className="max-w-lg text-display text-balance max-md:text-2xl">
            ¿Cuál fue tu primera compra?
          </p>
          <Button size="lg" onClick={() => onAdd()} className="max-md:h-11">
            <Plus />
            Agregar activo
          </Button>
        </div>
      ) : (
        <>
          {onAll ? (
            <button
              type="button"
              aria-current={selected === ALL || undefined}
              onClick={onAll}
              className={cn(
                "-mx-3 mb-4 flex w-[calc(100%+1.5rem)] cursor-pointer items-center justify-between rounded-lg px-3 py-3 text-left hover:bg-muted/60 active:bg-muted aria-[current=true]:bg-card aria-[current=true]:shadow-card",
                FOCUS,
              )}
            >
              <span>
                <span className="font-medium">Todo</span>
                <Total pos={pos} missing={missing} small />
              </span>
              <ChevronRight className="text-muted-foreground md:hidden" />
            </button>
          ) : (
            <Total pos={pos} missing={missing} />
          )}
          {pos.gain && pos.value && (
            <dl
              className={cn(
                "flex flex-wrap gap-x-10 gap-y-4 text-sm",
                compact ? "mb-4" : "mt-6 mb-10",
              )}
            >
              {/* Compact: the open statement has the figures, this is only the bars' legend. */}
              <Stat
                title="Del activo"
                value={compact ? "" : signed(pos.gain.asset, "cop")}
                swatch={FILL.asset}
              />
              <Stat
                title="Del dólar"
                value={compact ? "" : signed(pos.gain.fx, "cop")}
                swatch={FILL.fx}
              />
              {!compact && (
                <Stat
                  title="Valor"
                  value={money(pos.value.cop, "cop")}
                  sub={money(pos.value.usd, "usd")}
                />
              )}
            </dl>
          )}
          <ul className="-mx-3 flex flex-col">
            {mine.map((r) => (
              <li key={r.symbol}>
                <BarRow
                  row={r}
                  lo={lo}
                  hi={hi}
                  onOpen={() => onOpen(r.symbol)}
                  compact={compact}
                  active={selected === r.symbol}
                />
              </li>
            ))}
          </ul>
          {tracked.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-3 text-sm text-muted-foreground">Sin comprar</h2>
              <ul className="flex flex-wrap gap-2">
                {tracked.map((r) => (
                  <li key={r.symbol}>
                    <button
                      type="button"
                      onClick={() => onOpen(r.symbol)}
                      className={cn(
                        "chip flex cursor-pointer items-center gap-2 px-4 text-sm hover:bg-muted active:bg-track max-md:h-11",
                        FOCUS,
                      )}
                    >
                      {r.name}
                      {r.quote !== null && (
                        <span className="mono-dim">{money(r.quote, "usd")}</span>
                      )}
                      <Verdict row={r} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  )
}

export function Origen({ state }: { state: State }) {
  const book = useBook(state)
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const current = book.rows.find((r) => r.symbol === open)
  return (
    <>
      <Header book={book} onAdd={() => setAdding(true)} />
      <Overview book={book} onOpen={setOpen} onAdd={() => setAdding(true)} />
      <AddAsset book={book} open={adding} onOpenChange={setAdding} onAdded={setOpen} />
      <Drialog open={!!current} onOpenChange={(o) => !o && setOpen(null)}>
        <DrialogContent
          aria-describedby={undefined}
          className="max-h-[85dvh] overflow-y-auto md:max-w-xl"
        >
          <DrialogHeader>
            <DrialogTitle className="pr-8">{current?.name}</DrialogTitle>
          </DrialogHeader>
          <div className="min-w-0 max-md:overflow-y-auto max-md:px-4 max-md:pb-6">
            {current && <Operations book={book} rows={[current]} />}
          </div>
        </DrialogContent>
      </Drialog>
    </>
  )
}

function Total({ pos, missing, small }: { pos: Position; missing: string[]; small?: boolean }) {
  if (!pos.gain) return null
  return (
    <>
      <span
        className={cn(
          "block text-display tabular-nums max-md:text-2xl",
          small && "mt-1 text-2xl",
          tone(pos.gain.cop),
        )}
      >
        {signed(pos.gain.cop, "cop")}
      </span>
      <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-sm text-muted-foreground">
        <span>{signed(pos.gain.usd, "usd")}</span>
        <span>{pct(pos, "cop")}</span>
        <Missing names={missing} />
      </span>
    </>
  )
}

function Stat({
  title,
  value,
  sub,
  swatch,
}: {
  title: string
  value: string
  sub?: string
  swatch?: string
}) {
  return (
    <div>
      <dt className="flex items-center gap-2 text-muted-foreground">
        {swatch && <span className={cn("size-2.5 rounded-xs", swatch)} />}
        {title}
      </dt>
      {value && (
        <dd className="mt-1 font-mono">
          {value}
          {sub && <span className="ml-2 text-muted-foreground">{sub}</span>}
        </dd>
      )}
    </div>
  )
}

const extent = (g: Gain): [number, number] => [
  Math.min(0, g.asset) + Math.min(0, g.fx),
  Math.max(0, g.asset) + Math.max(0, g.fx),
]

function BarRow({
  row: r,
  lo,
  hi,
  onOpen,
  compact,
  active,
}: {
  row: Row
  lo: number
  hi: number
  onOpen: () => void
  compact?: boolean
  active?: boolean
}) {
  const { pos } = r
  const g = pos.gain
  const x = (n: number) => ((n - lo) / (hi - lo)) * 100
  // Asset touches zero; the dollar part stacks outwards when both share a sign.
  const fxFrom = g && Math.sign(g.asset) === Math.sign(g.fx) ? g.asset : 0
  const segment = (from: number, size: number, fill: string) => (
    <span
      className={cn("absolute inset-y-0 rounded-xs", fill)}
      style={{
        left: `${x(Math.min(from, from + size))}%`,
        width: `max(2px, calc(${(Math.abs(size) / (hi - lo)) * 100}% - ${from ? 2 : 0}px))`,
        marginLeft: from && size > 0 ? 2 : 0,
      }}
    />
  )
  const button = (
    <button
      type="button"
      aria-current={active || undefined}
      onClick={onOpen}
      className={cn(
        GRID,
        !compact && WIDE,
        "aria-[current=true]:bg-card aria-[current=true]:shadow-card w-full cursor-pointer rounded-lg px-3 py-3 text-left hover:bg-muted/60 active:bg-muted",
        FOCUS,
      )}
    >
      <span className="min-w-0">
        <span className="flex items-baseline gap-2">
          <span className="truncate font-medium">{r.name}</span>
          <Verdict row={r} />
        </span>
        {pos.qty > 0 && !pos.broken && (
          <span className="mono-dim mt-1 block truncate">
            {qtyText(pos.qty)} a {money(pos.cost.usd / pos.qty, "usd")}
          </span>
        )}
      </span>
      <span className={cn("relative h-3", compact ? "order-last col-span-2" : UNDER)}>
        {g && (
          <>
            {segment(0, g.asset, FILL.asset)}
            {segment(fxFrom, g.fx, FILL.fx)}
            <span
              className="absolute -inset-y-2 w-px bg-muted-foreground"
              style={{ left: `${x(0)}%` }}
            />
          </>
        )}
      </span>
      <span className="text-right font-mono text-xs">
        {pos.broken && <span className="font-sans text-destructive">Historial incompleto</span>}
        {g && (
          <>
            <span className={cn("block text-sm", tone(g.cop))}>{signed(g.cop, "cop")}</span>
            <span className="mt-1 block text-muted-foreground">{signed(g.usd, "usd")}</span>
          </>
        )}
      </span>
    </button>
  )
  if (!g || !pos.value) return button
  return (
    <Tooltip disableHoverableContent>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="right" className="pointer-events-none">
        <span className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1">
          <span>Del activo</span>
          <span className="text-right font-mono">{signed(g.asset, "cop")}</span>
          <span>Del dólar</span>
          <span className="text-right font-mono">{signed(g.fx, "cop")}</span>
          <span>Valor</span>
          <span className="text-right font-mono">{money(pos.value.cop, "cop")}</span>
        </span>
      </TooltipContent>
    </Tooltip>
  )
}
