import { useState, type ReactNode } from "react"
import {
  Bot,
  ChartNoAxesColumn,
  CircleAlert,
  House,
  Menu,
  MessageSquare,
  Plus,
  RotateCw,
  Search,
  Trash2,
} from "lucide-react"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogHeader, DrialogTitle } from "@/core/ui/drialog"
import { Field, FieldLabel } from "@/core/ui/field"
import { Input } from "@/core/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/core/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import {
  CATALOG,
  TODAY,
  TRM,
  dateText,
  label,
  money,
  netUsd,
  newId,
  qtyText,
  rateText,
  type Book,
  type Currency,
  type Op,
  type OpType,
  type Row,
} from "./data"

import { Gauge } from "./valuation"

export const FOCUS = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50"

// ---------- Static app chrome, for context only ----------

const NAV = "flex h-8 items-center gap-2 rounded-pill px-2 text-sm [&_svg]:size-4"
const DOCK =
  "flex h-14 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground [&_svg]:size-5"

export function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-dvh overflow-hidden">
      <aside className="flex w-60 shrink-0 flex-col gap-6 border-r border-sidebar-border bg-sidebar p-2 pt-4 max-md:hidden">
        <span className="px-2 text-lg font-semibold tracking-tight">Octa</span>
        <nav className="flex flex-col gap-0.5">
          <span className={NAV}>
            <Plus />
            Nuevo notebook
          </span>
          <span className={NAV}>
            <Search />
            Buscar
          </span>
          <span className={NAV}>
            <MessageSquare />
            Chat
          </span>
          <span aria-current="page" className={cn(NAV, "bg-sidebar-accent font-medium")}>
            <ChartNoAxesColumn />
            Inversiones
          </span>
        </nav>
        <div className="flex flex-col gap-0.5">
          <span className="px-2 pb-1 text-xs text-muted-foreground">Activos</span>
          {["El inversor inteligente", "Sistemas distribuidos", "Inglés"].map((n) => (
            <span key={n} className={cn(NAV, "truncate")}>
              {n}
            </span>
          ))}
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-shell px-4 pt-9 pb-28 sm:px-8">{children}</div>
      </main>
      <div className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-background/85 backdrop-blur md:hidden">
        <span className={DOCK}>
          <Menu />
          Menú
        </span>
        <span className={DOCK}>
          <House />
          Inicio
        </span>
        <span className={DOCK}>
          <Search />
          Buscar
        </span>
        <span className={DOCK}>
          <Bot />
          Agente
        </span>
      </div>
    </div>
  )
}

// ---------- Header ----------

export function Header({
  book,
  onAdd,
  children,
}: {
  book: Book
  onAdd: () => void
  children?: ReactNode
}) {
  const empty = !book.loading && book.rows.length === 0
  useSafeHotkeys("n", onAdd, { preventDefault: true })
  return (
    <header className="mb-6">
      <div className="flex flex-wrap items-center gap-2 max-md:gap-1">
        <h1 className="mr-auto text-2xl font-semibold tracking-tight max-md:text-xl">
          Inversiones
        </h1>
        {!empty && !book.loading && (
          <>
            <Button
              variant="ghost"
              onClick={book.refresh}
              disabled={book.refreshing}
              aria-label="Actualizar precios"
              title="Actualizar precios"
              className="font-mono text-xs text-muted-foreground max-md:h-11 max-md:px-2"
            >
              <RotateCw
                className={cn(
                  "size-3.5",
                  book.refreshing && "animate-spin motion-reduce:animate-none",
                )}
              />
              {book.status === "none" ? "Sin precios" : book.at}
            </Button>
            {children}
            <Button
              variant="secondary"
              onClick={onAdd}
              aria-label="Agregar activo"
              className="max-md:size-11 max-md:px-0"
            >
              <Plus />
              <span className="max-md:hidden">Agregar activo</span>
            </Button>
          </>
        )}
      </div>
      {book.status === "error" && (
        <p role="alert" className="mt-2 flex items-start gap-2 text-sm">
          <CircleAlert className="mt-0.5 shrink-0 text-destructive" />
          No se actualizaron las acciones. Sus precios son del 24 dic, 16:00.
        </p>
      )}
    </header>
  )
}

// Rows left out of the total are named: otherwise the total looks complete and is not.
export function Missing({ names }: { names: string[] }) {
  if (names.length === 0) return null
  return <span className="text-xs text-muted-foreground">sin {names.join(", ")}</span>
}

export function Verdict({ row }: { row: Row }) {
  const text = label(row)
  return (
    text && (
      <span className="flex shrink-0 items-center gap-1.5 self-center text-xs text-muted-foreground">
        <Gauge row={row} small />
        {text}
      </span>
    )
  )
}

// ---------- Add asset ----------

export function AssetSearch({ book, onAdded }: { book: Book; onAdded: (symbol: string) => void }) {
  const [q, setQ] = useState("")
  const term = q.trim().toLowerCase()
  const free = CATALOG.filter((a) => !book.rows.some((r) => r.symbol === a.symbol))
  const hits = free.filter((a) => `${a.symbol} ${a.name}`.toLowerCase().includes(term)).slice(0, 6)
  const already = book.rows.find((r) => r.symbol.toLowerCase() === term)
  const pick = (symbol: string) => {
    book.addAsset(symbol)
    onAdded(symbol)
  }
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (already) onAdded(already.symbol)
        else if (term && hits[0]) pick(hits[0].symbol)
      }}
    >
      <Input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Apple, BTC…"
        aria-label="Buscar activo"
        className="h-11"
      />
      <ul className="min-h-66">
        {hits.map((a) => (
          <li key={a.symbol}>
            <button
              type="button"
              onClick={() => pick(a.symbol)}
              className={cn(
                "flex h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-sm hover:bg-muted active:bg-track",
                FOCUS,
              )}
            >
              <span className="w-14 shrink-0 font-mono text-xs">{a.symbol}</span>
              <span className="truncate">{a.name}</span>
            </button>
          </li>
        ))}
        {hits.length === 0 && (
          <li className="px-3 py-3 text-sm text-muted-foreground">
            {already ? `Ya tenés ${already.name}.` : "Solo acciones de EE. UU. y crypto."}
          </li>
        )}
      </ul>
    </form>
  )
}

export function AddAsset({
  book,
  open,
  onOpenChange,
  onAdded,
}: {
  book: Book
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdded: (symbol: string) => void
}) {
  return (
    <Drialog open={open} onOpenChange={onOpenChange}>
      <DrialogContent aria-describedby={undefined} className="md:max-w-md">
        <DrialogHeader>
          <DrialogTitle>Agregar activo</DrialogTitle>
        </DrialogHeader>
        <div className="max-md:px-4 max-md:pb-6">
          <AssetSearch
            book={book}
            onAdded={(s) => {
              onOpenChange(false)
              onAdded(s)
            }}
          />
        </div>
      </DrialogContent>
    </Drialog>
  )
}

// ---------- Operations: list + inline form. Every variant hosts it somewhere different. ----------

const TYPE: Record<OpType, string> = { compra: "Compra", venta: "Venta", dividendo: "Dividendo" }
const opPrice = (o: Op) =>
  o.currency === "COP"
    ? money(o.price, "cop")
    : money(o.price, "usd").replace("US$", o.currency === "USD" ? "US$" : `${o.currency} `)

export function Operations({
  book,
  rows,
  showSymbol,
}: {
  book: Book
  rows: Row[]
  showSymbol?: boolean
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const close = () => setEditing(null)
  const ops = rows.flatMap((r) => r.ops).toSorted((a, b) => b.date.localeCompare(a.date))
  const only = rows.length === 1 && !showSymbol ? rows[0] : null
  return (
    <div className="flex flex-col gap-1">
      {only &&
        (editing === "new" ? (
          <OpForm symbol={only.symbol} book={book} onClose={close} />
        ) : (
          <Button
            variant="secondary"
            onClick={() => setEditing("new")}
            className="mb-2 self-start max-md:h-11"
          >
            <Plus />
            Operación
          </Button>
        ))}
      <ul className="flex flex-col">
        {ops.map((o) => (
          <li key={o.id}>
            {editing === o.id ? (
              <OpForm symbol={o.symbol} op={o} book={book} onClose={close} />
            ) : (
              <button
                type="button"
                onClick={() => setEditing(o.id)}
                className={cn(
                  "-mx-3 grid w-[calc(100%+1.5rem)] cursor-pointer grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-lg px-3 py-2 text-left hover:bg-muted active:bg-track",
                  FOCUS,
                )}
              >
                <span className="truncate text-sm">
                  {showSymbol && <span className="mr-2 font-mono text-xs">{o.symbol}</span>}
                  {TYPE[o.type]}
                  {o.type !== "dividendo" && (
                    <span className="mono ml-2">
                      {qtyText(o.qty)} × {opPrice(o)}
                    </span>
                  )}
                </span>
                <span className="mono text-right">{money(netUsd(o), "usd")}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {dateText(o.date)}
                  {o.reason && ` · ${o.reason}`}
                </span>
                <span className="mono-dim text-right" title="Tasa de compra">
                  a ${rateText(o.rate)}
                </span>
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

const CURRENCIES: Currency[] = ["USD", "USDT", "USDC", "COP"]
const CONTROL = "h-9 max-md:h-11"

function OpForm({
  symbol,
  op,
  book,
  onClose,
}: {
  symbol: string
  op?: Op
  book: Book
  onClose: () => void
}) {
  const [d, setD] = useState({
    type: op?.type ?? ("compra" as OpType),
    currency: op?.currency ?? ("USD" as Currency),
    date: op?.date ?? TODAY,
    qty: op ? String(op.qty) : "",
    price: op ? String(op.price) : "",
    fee: op?.fee ? String(op.fee) : "",
    rate: String(op?.rate ?? TRM),
    reason: op?.reason ?? "",
  })
  const [confirming, setConfirming] = useState(false)
  const set = (k: keyof typeof d) => (e: { target: { value: string } }) =>
    setD((x) => ({ ...x, [k]: e.target.value }))
  const dividend = d.type === "dividendo"
  const number = (k: "qty" | "price" | "fee" | "rate", text: string, optional?: boolean) => (
    <Field className="gap-1">
      <FieldLabel htmlFor={k}>{text}</FieldLabel>
      <Input
        id={k}
        type="number"
        inputMode="decimal"
        step="any"
        min={optional ? 0 : 0.00000001}
        required={!optional}
        placeholder={optional ? "0" : undefined}
        autoFocus={!op && k === (dividend ? "price" : "qty")}
        value={d[k]}
        onChange={set(k)}
        className={cn(CONTROL, "font-mono text-sm")}
      />
    </Field>
  )
  return (
    <form
      onKeyDown={(e) => {
        if (e.key !== "Escape") return
        e.stopPropagation()
        onClose()
      }}
      onSubmit={(e) => {
        e.preventDefault()
        book.saveOp({
          id: op?.id ?? newId(),
          symbol,
          type: d.type,
          currency: d.currency,
          date: d.date,
          qty: dividend ? 1 : Number(d.qty),
          price: Number(d.price),
          fee: Number(d.fee),
          rate: Number(d.rate),
          reason: d.reason.trim(),
        })
        onClose()
      }}
      className="fade-in my-2 flex flex-col gap-4 rounded-lg bg-muted/50 p-4"
    >
      <ToggleGroup
        type="single"
        aria-label="Tipo"
        value={d.type}
        onValueChange={(v) => v && setD((x) => ({ ...x, type: v as OpType }))}
        className="max-md:h-11"
      >
        {(Object.keys(TYPE) as OpType[]).map((t) => (
          <ToggleGroupItem key={t} value={t} className="max-md:h-9">
            {TYPE[t]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        {!dividend && number("qty", "Cantidad")}
        {number("price", dividend ? "Monto" : "Precio")}
        <Field className="gap-1">
          <FieldLabel htmlFor="currency">Moneda</FieldLabel>
          <Select
            value={d.currency}
            onValueChange={(v) => setD((x) => ({ ...x, currency: v as Currency }))}
          >
            <SelectTrigger
              id="currency"
              className="data-[size=default]:h-9 max-md:data-[size=default]:h-11"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {CURRENCIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {number("fee", "Comisión", true)}
        <Field className="gap-1">
          <FieldLabel htmlFor="date">Fecha</FieldLabel>
          <Input
            id="date"
            type="date"
            required
            max={TODAY}
            value={d.date}
            onChange={set("date")}
            className={cn(CONTROL, "font-mono text-sm")}
          />
        </Field>
        {number("rate", "COP por dólar")}
      </div>
      <Input
        value={d.reason}
        onChange={set("reason")}
        aria-label="Razón"
        placeholder="¿Por qué?"
        className={CONTROL}
      />
      <div className="flex items-center gap-2">
        <Button type="submit" className="max-md:h-11">
          Guardar
        </Button>
        <Button type="button" variant="ghost" onClick={onClose} className="max-md:h-11">
          Cancelar
        </Button>
        {op && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Borrar operación"
            title="Borrar operación"
            onClick={() => setConfirming(true)}
            className="ml-auto hover:text-destructive max-md:size-11"
          >
            <Trash2 />
          </Button>
        )}
      </div>
      {op && (
        <ConfirmDelete
          open={confirming}
          onOpenChange={setConfirming}
          what={`${TYPE[op.type]} de ${symbol}, ${dateText(op.date)}`}
          onConfirm={() => {
            book.removeOp(op.id)
            onClose()
          }}
        />
      )}
    </form>
  )
}
