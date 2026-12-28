// Master/detail: a persistent selection, no modals. "Todo" is the portfolio, read the same way.
import { useState } from "react"
import { ChevronLeft } from "lucide-react"
import { useIsMobile } from "@/core/hooks/use-mobile"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Card } from "@/core/ui/card"
import { Skeleton } from "@/core/ui/skeleton"
import {
  money,
  pct,
  qtyText,
  signed,
  tone,
  useBook,
  type Money,
  type Position,
  type Row,
  type State,
} from "./data"
import { AddAsset, AssetSearch, FOCUS, Header, Missing, Operations } from "./shared"
import { Valuation } from "./valuation"

const ALL = "*"

export function Panel({ state }: { state: State }) {
  const book = useBook(state)
  const mobile = useIsMobile()
  // null = nothing chosen yet: "Todo" on desktop, the list on mobile.
  const [picked, setPicked] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const mine = book.rows
    .filter((r) => !r.tracked)
    .toSorted((a, b) => (b.pos.value?.usd ?? b.pos.cost.usd) - (a.pos.value?.usd ?? a.pos.cost.usd))
  const tracked = book.rows.filter((r) => r.tracked)
  const selected = picked ?? (mobile ? null : ALL)
  const row = book.rows.find((r) => r.symbol === selected)

  if (!book.loading && book.rows.length === 0)
    return (
      <>
        <Header book={book} onAdd={() => {}} />
        <Card className="max-w-md px-4">
          <AssetSearch book={book} onAdded={setPicked} />
        </Card>
      </>
    )

  const list = (
    <nav aria-label="Activos" className="flex flex-col gap-0.5">
      <Item
        active={selected === ALL}
        onClick={() => setPicked(ALL)}
        name="Todo"
        pos={book.total.pos}
      />
      <div className="my-2 h-px bg-border" />
      {mine.map((r) => (
        <Item
          key={r.symbol}
          active={selected === r.symbol}
          onClick={() => setPicked(r.symbol)}
          name={r.name}
          pos={r.pos}
        />
      ))}
      {tracked.length > 0 && (
        <h2 className="px-3 pt-4 pb-1 text-xs text-muted-foreground">Sin comprar</h2>
      )}
      {tracked.map((r) => (
        <Item
          key={r.symbol}
          active={selected === r.symbol}
          onClick={() => setPicked(r.symbol)}
          name={r.name}
        />
      ))}
    </nav>
  )

  return (
    <>
      <Header book={book} onAdd={() => setAdding(true)} />
      {book.loading ? (
        <div className="grid gap-6 md:grid-cols-[17rem_1fr]">
          <div className="flex flex-col gap-0.5">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="flex h-13 items-center justify-between px-3">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-8 w-20" />
              </div>
            ))}
          </div>
          <Card className="gap-4 p-6 max-md:hidden">
            <Skeleton className="h-7 w-40" />
            {Array.from({ length: 7 }, (_, i) => (
              <Skeleton key={i} className="h-5 w-full" />
            ))}
          </Card>
        </div>
      ) : (
        <div className="grid items-start gap-6 md:grid-cols-[17rem_minmax(0,1fr)]">
          {(!mobile || !selected) && list}
          {selected && (
            <div>
              {mobile && (
                <Button variant="ghost" onClick={() => setPicked(null)} className="mb-2 -ml-3 h-11">
                  <ChevronLeft />
                  Activos
                </Button>
              )}
              <Card className="gap-8 p-6 max-md:p-4">
                <Detail
                  key={selected}
                  row={row}
                  pos={row?.pos ?? book.total.pos}
                  missing={row ? [] : book.total.missing}
                />
                <Operations
                  key={`ops-${selected}`}
                  book={book}
                  rows={row ? [row] : mine}
                  showSymbol={!row}
                />
              </Card>
            </div>
          )}
        </div>
      )}
      <AddAsset book={book} open={adding} onOpenChange={setAdding} onAdded={setPicked} />
    </>
  )
}

function Item({
  name,
  pos,
  active,
  onClick,
}: {
  name: string
  pos?: Position
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-current={active || undefined}
      onClick={onClick}
      className={cn(
        "flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-card active:bg-muted aria-[current=true]:bg-card aria-[current=true]:shadow-card",
        FOCUS,
      )}
    >
      <span className={cn("truncate font-medium", !pos && "text-muted-foreground")}>{name}</span>
      {pos?.broken && <span className="shrink-0 text-xs text-destructive">Incompleto</span>}
      {pos?.value && pos.gain && (
        <span className="shrink-0 text-right font-mono text-xs">
          <span className="block">{money(pos.value.usd, "usd")}</span>
          <span className={tone(pos.gain.usd)}>{pct(pos, "usd")}</span>
        </span>
      )}
    </button>
  )
}

export function Detail({ row, pos, missing }: { row?: Row; pos: Position; missing: string[] }) {
  const held = !row?.tracked
  const { gain } = pos
  return (
    <section>
      <div className="flex items-baseline gap-3">
        <h2 className="truncate text-xl font-semibold tracking-tight">{row?.name ?? "Todo"}</h2>
        <Missing names={missing} />
        {row?.quote != null && (
          <span className="ml-auto shrink-0 font-mono text-sm">{money(row.quote, "usd")}</span>
        )}
      </div>
      {row && pos.qty > 0 && !pos.broken && (
        <p className="mono-dim mt-1">
          {qtyText(pos.qty)} a {money(pos.cost.usd / pos.qty, "usd")}
        </p>
      )}
      {pos.broken && (
        <p role="alert" className="mt-4 text-sm">
          <span className="text-destructive">Historial incompleto.</span> Vendiste más de lo que
          compraste: falta una compra.
        </p>
      )}
      {held && !pos.broken && (
        <table className="mt-6 w-full border-collapse text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <td />
              <th className="pb-2 text-right font-normal">USD</th>
              <th className="pb-2 text-right font-normal">COP</th>
            </tr>
          </thead>
          <tbody>
            <Line title="Costo" m={pos.cost} />
            <Line title="Valor" m={pos.value} />
            <Line title="Sin vender" m={pos.unrealized} plus top />
            {pos.realized.usd !== 0 && <Line title="Vendido" m={pos.realized} plus />}
            {pos.dividends.usd !== 0 && <Line title="Dividendos" m={pos.dividends} plus />}
            <Line title="Ganancia" m={gain} plus strong top />
            {gain && (
              <>
                <Line title="Del activo" m={{ cop: gain.asset }} plus sub />
                <Line title="Del dólar" m={{ cop: gain.fx }} plus sub />
              </>
            )}
          </tbody>
        </table>
      )}
      {row && row.kind === "acción" && (
        <div className="mt-8">
          <Valuation row={row} />
        </div>
      )}
    </section>
  )
}

function Line({
  title,
  m,
  plus,
  strong,
  sub,
  top,
}: {
  title: string
  m: Partial<Money> | null
  plus?: boolean
  strong?: boolean
  sub?: boolean
  top?: boolean
}) {
  const cell = (cur: "usd" | "cop") => {
    const n = m?.[cur]
    return (
      <td
        className={cn(
          "pl-3 text-right font-mono text-xs whitespace-nowrap",
          strong && n != null && tone(n),
        )}
      >
        {n != null && (plus ? signed(n, cur) : money(n, cur))}
      </td>
    )
  }
  return (
    <tr
      className={cn(
        "h-8",
        top && "border-t",
        strong && "font-semibold",
        sub && "text-muted-foreground",
      )}
    >
      <th
        className={cn(
          "text-left font-normal whitespace-nowrap",
          strong && "font-semibold",
          sub && "pl-4",
        )}
      >
        {title}
      </th>
      {cell("usd")}
      {cell("cop")}
    </tr>
  )
}
