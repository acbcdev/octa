// Round 3: Inversiones as a full section of Hoy (Reparto), with three takes on its total. Data and totals come from the portfolio prototype.
import type { ReactNode } from "react"
import { CircleAlert, RotateCw } from "lucide-react"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Skeleton } from "@/core/ui/skeleton"
import {
  STATES as BOOK_STATES,
  money,
  pct,
  percent,
  qtyText,
  signed,
  tone,
  total,
  useBook,
  type Book,
  type Row,
  type State as BookState,
} from "../inversiones/data"
import { FOCUS, Missing } from "../inversiones/shared"

export const STATES = [
  "default",
  "pérdida",
  "signos opuestos",
  "cargando",
  "sin precio",
  "error",
  "incompleto",
  "desborde",
] as const
export type State = (typeof STATES)[number]

// Subsets of the same portfolio whose real sum lands on each case.
const ONLY: Partial<Record<State, string[]>> = {
  pérdida: ["JPM", "KO", "BTC", "ETH"],
  "signos opuestos": ["AAPL", "JPM", "KO", "BTC", "ETH"],
}
const MAX = 5

function useSection(state: State) {
  const only = ONLY[state]
  const bookState: BookState = only ? "default" : (state as BookState)
  const book = useBook(bookState)
  const mine = book.rows.filter((r) => !r.tracked && (!only || only.includes(r.symbol)))
  return {
    book: { ...book, rows: mine, total: total(mine) } as Book,
    href: `/prototypes/inversiones/index.html?v=3&s=${BOOK_STATES.indexOf(bookState) + 1}`,
  }
}
type Section = ReturnType<typeof useSection>

const top = (rows: Row[], by: (r: Row) => number, n = MAX) =>
  rows.toSorted((a, b) => by(b) - by(a)).slice(0, n)
const worth = (r: Row) => r.pos.value?.cop ?? r.pos.cost.cop

// Same header as Hábitos and Notebooks: title + count open the full screen, actions on the right.
function Shell({ book, href, children }: Section & { children: ReactNode }) {
  return (
    <section className="mb-8">
      <div className="mb-4 flex items-center gap-3">
        <h2 className="text-xl font-semibold tracking-tight">
          <a
            href={href}
            className={cn(
              "group flex items-baseline gap-3 rounded-md max-md:flex-col max-md:items-start max-md:gap-0.5",
              FOCUS,
            )}
          >
            Inversiones
            {!book.loading && (
              <span className="mono-dim whitespace-nowrap transition-colors group-hover:text-foreground">
                {book.rows.length} activos
              </span>
            )}
          </a>
        </h2>
        <div className="ml-auto flex items-center gap-3 max-md:gap-2">
          {!book.loading && (
            <Button
              variant="ghost"
              onClick={book.refresh}
              disabled={book.refreshing}
              aria-label="Actualizar precios"
              title="Actualizar precios"
              className="font-mono text-xs text-muted-foreground max-md:h-10 max-md:px-2"
            >
              {book.status === "error" ? (
                <CircleAlert className="size-3.5 text-destructive" />
              ) : (
                <RotateCw
                  className={cn(
                    "size-3.5",
                    book.refreshing && "animate-spin motion-reduce:animate-none",
                  )}
                />
              )}
              {book.status === "none"
                ? "Sin precios"
                : book.status === "error"
                  ? "24 dic"
                  : book.at}
            </Button>
          )}
          <Button variant="secondary" asChild className="max-md:h-10 max-md:px-4">
            <a href={href}>Todos</a>
          </Button>
        </div>
      </div>
      {children}
    </section>
  )
}

// ---------- The total: three takes ----------

const Usd = ({ children }: { children: ReactNode }) => (
  <span className="font-mono text-sm whitespace-nowrap text-muted-foreground">{children}</span>
)

// 1. Banda: gain and value share one line on top; the list gets the full width.
function Banda({ book }: { book: Book }) {
  const { pos, missing } = book.total
  if (!pos.gain || !pos.value) return null
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
      <div>
        <p
          className={cn(
            "text-display whitespace-nowrap tabular-nums max-md:text-2xl",
            tone(pos.gain.cop),
          )}
        >
          {signed(pos.gain.cop, "cop")}
        </p>
        <p className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <Usd>{signed(pos.gain.usd, "usd")}</Usd>
          <Usd>{pct(pos, "cop")}</Usd>
          <Missing names={missing} />
        </p>
      </div>
      <div className="md:text-right">
        <p className="text-sm text-muted-foreground">Valor</p>
        <p className="mt-1 font-mono text-lg whitespace-nowrap">{money(pos.value.cop, "cop")}</p>
        <Usd>{money(pos.value.usd, "usd")}</Usd>
      </div>
    </div>
  )
}

// 2. Cuenta: the column is a statement. Its lines add up to the gain on top.
function Cuenta({ book }: { book: Book }) {
  const { pos, missing } = book.total
  if (!pos.gain || !pos.value || !pos.unrealized) return null
  const lines: [string, number][] = [
    ["Activo sin vender", pos.unrealized.asset],
    ["Dólar sin vender", pos.unrealized.fx],
    ["Vendido", pos.realized.cop],
    ["Dividendos", pos.dividends.cop],
  ]
  return (
    <div className="flex h-full flex-col">
      <p className={cn("text-2xl font-light whitespace-nowrap tabular-nums", tone(pos.gain.cop))}>
        {signed(pos.gain.cop, "cop")}
      </p>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <Usd>{signed(pos.gain.usd, "usd")}</Usd>
        <Usd>{pct(pos, "cop")}</Usd>
        <Missing names={missing} />
      </p>
      <dl className="mt-6 text-sm">
        {lines
          .filter(([, n]) => n !== 0)
          .map(([title, n]) => (
            <div key={title} className="flex h-8 items-center justify-between gap-3">
              <dt className="text-muted-foreground">{title}</dt>
              <dd className="font-mono text-xs">{signed(n, "cop")}</dd>
            </div>
          ))}
      </dl>
      <dl className="mt-auto flex items-baseline justify-between gap-3 border-t pt-4 text-sm">
        <dt className="font-medium">Valor</dt>
        <dd className="text-right">
          <span className="block font-mono whitespace-nowrap">{money(pos.value.cop, "cop")}</span>
          <span className="mono-dim mt-1 block">{money(pos.value.usd, "usd")}</span>
        </dd>
      </dl>
    </div>
  )
}

// 3. Valor: what the bar splits is the headline; the gain is the footnote.
function Valor({ book }: { book: Book }) {
  const { pos, missing } = book.total
  if (!pos.gain || !pos.value) return null
  return (
    <div className="flex h-full flex-col justify-between gap-6">
      <div>
        <p className="text-2xl font-light tracking-tight whitespace-nowrap tabular-nums">
          {money(pos.value.cop, "cop")}
        </p>
        <p className="mt-2">
          <Usd>{money(pos.value.usd, "usd")}</Usd>
        </p>
      </div>
      <div>
        <p className="flex items-baseline justify-between gap-3 text-sm">
          <span className="text-muted-foreground">Ganancia</span>
          <span className={cn("font-mono text-lg whitespace-nowrap", tone(pos.gain.cop))}>
            {signed(pos.gain.cop, "cop")}
          </span>
        </p>
        <p className="mt-1 flex flex-wrap items-baseline justify-end gap-x-4 gap-y-1">
          <Missing names={missing} />
          <Usd>{signed(pos.gain.usd, "usd")}</Usd>
          <Usd>{pct(pos, "cop")}</Usd>
        </p>
      </div>
    </div>
  )
}

type Props = { state: State }
export const RepartoBanda = ({ state }: Props) => <Reparto state={state} head={Banda} stacked />
export const RepartoCuenta = ({ state }: Props) => <Reparto state={state} head={Cuenta} />
export const RepartoValor = ({ state }: Props) => <Reparto state={state} head={Valor} />

// ---------- Reparto: where is the money? (chosen in round 2) ----------

// One ink, stepped down by size: the biggest holding is the strongest.
const ink = (i: number) => ({
  background: `color-mix(in oklab, var(--foreground) ${[92, 70, 52, 38, 28, 20][i]}%, var(--card))`,
})

function Reparto({
  state,
  head: Head,
  stacked,
}: Props & { head: (p: { book: Book }) => ReactNode; stacked?: boolean }) {
  const section = useSection(state)
  const { book, href } = section
  const all = book.total.pos.value?.cop ?? 0
  const held = book.rows.filter((r) => r.pos.broken || r.pos.qty > 0)
  const known = held.filter((r) => r.pos.value)
  const shown = top(known.length ? known : held, worth)
  const rest = known.filter((r) => !shown.includes(r))
  const restValue = rest.reduce((n, r) => n + r.pos.value!.cop, 0)
  const parts = all
    ? [...shown.map((r) => r.pos.value!.cop / all), ...(rest.length ? [restValue / all] : [])]
    : []
  return (
    <Shell {...section}>
      <div
        className={cn(
          "grid grid-cols-1 gap-x-12 gap-y-6 rounded-xl bg-card p-6 shadow-card max-md:p-4",
          !stacked && "md:grid-cols-[17rem_minmax(0,1fr)]",
        )}
      >
        {book.loading ? (
          <>
            <Skeleton className={stacked ? "h-20 max-w-80" : "h-32 md:h-full"} />
            <Skeleton className={stacked ? "h-40 max-md:h-72" : "h-72"} />
          </>
        ) : (
          <>
            {all > 0 && <Head book={book} />}
            <div className={cn("min-w-0", !all && "md:col-span-2")}>
              {all > 0 && (
                <div aria-hidden className="mb-4 flex h-3 gap-0.5">
                  {parts.map((p, i) => (
                    <span
                      key={i}
                      className="min-w-0.5 rounded-xs"
                      style={{ ...ink(i), flexGrow: p, flexBasis: 0 }}
                    />
                  ))}
                </div>
              )}
              <ul
                className={cn(
                  "-mx-3",
                  stacked && "md:grid md:grid-flow-col md:grid-cols-2 md:grid-rows-3 md:gap-x-6",
                )}
              >
                {shown.map((r, i) => (
                  <li key={r.symbol}>
                    <a
                      href={href}
                      className={cn(
                        "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm hover:bg-muted active:bg-track",
                        FOCUS,
                      )}
                    >
                      {all > 0 && <span className="size-2.5 shrink-0 rounded-xs" style={ink(i)} />}
                      <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                      {all === 0 && !r.pos.broken && (
                        <span className="mono-dim">
                          {qtyText(r.pos.qty)} a {money(r.pos.cost.usd / r.pos.qty, "usd")}
                        </span>
                      )}
                      {r.pos.value && r.pos.gain && (
                        <>
                          <span className="font-mono text-xs text-muted-foreground max-md:hidden">
                            {money(r.pos.value.cop, "cop")}
                          </span>
                          <span
                            className={cn(
                              "w-32 text-right font-mono text-xs whitespace-nowrap",
                              tone(r.pos.gain.cop),
                            )}
                          >
                            {signed(r.pos.gain.cop, "cop")}
                          </span>
                          <span className="w-12 text-right font-mono text-xs">
                            {percent(r.pos.value.cop / all)}
                          </span>
                        </>
                      )}
                    </a>
                  </li>
                ))}
                {rest.length > 0 && (
                  <li>
                    <a
                      href={href}
                      className={cn(
                        "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-muted-foreground hover:bg-muted active:bg-track",
                        FOCUS,
                      )}
                    >
                      <span className="size-2.5 shrink-0 rounded-xs" style={ink(MAX)} />
                      <span className="flex-1">{rest.length} más</span>
                      <span className="font-mono text-xs">{percent(restValue / all)}</span>
                    </a>
                  </li>
                )}
              </ul>
            </div>
          </>
        )}
      </div>
    </Shell>
  )
}
