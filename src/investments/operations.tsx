import { useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { todayKey } from "@/core/lib/day"
import { cn } from "@/core/lib/utils"
import type { Asset, Currency, Operation } from "@/core/types/database"
import { Button } from "@/core/ui/button"
import { Field, FieldLabel } from "@/core/ui/field"
import { Input } from "@/core/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/core/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import { dayText, money, price, rate, units, curPrefix } from "@/investments/format"
import { CURRENCIES } from "@/investments/import"
import { useDeleteOperation, useSaveOperation, useTrm } from "@/investments/investments.api"
import { FOCUS } from "@/investments/overview"
import type { CashOperation, Holding } from "@/investments/portfolio"
import { netUsd } from "@/investments/position"

export const TYPES: Record<Operation["type"], string> = {
  buy: "Compra",
  sell: "Venta",
  dividend: "Dividendo",
  deposit: "Depósito",
  withdrawal: "Retiro",
}

const ASSET_TYPES: Operation["type"][] = ["buy", "sell", "dividend"]
const CASH_TYPES: Operation["type"][] = ["deposit", "withdrawal"]
const EMPTY_CASH: CashOperation[] = []

// Las Operaciones de un Activo, o de todos (con su símbolo y efectivo) cuando no se pasa ninguno.
export function Operations({
  holdings,
  cashFlows = EMPTY_CASH,
  asset,
}: {
  holdings: Holding[]
  cashFlows?: CashOperation[]
  asset?: Asset
}) {
  const hasDeposits = cashFlows.some((op) => op.type === "deposit")
  // Id de la Operación abierta, "new" para el alta, null si ninguna.
  const [editing, setEditing] = useState<string | null>(null)
  const close = () => setEditing(null)
  const remove = useDeleteOperation()
  const rows: { op: Operation; symbol: string | null }[] = [
    ...holdings
      .filter((h) => !asset || h.asset.id === asset.id)
      .flatMap((h) => h.operations.map((op) => ({ op, symbol: h.asset.symbol }))),
    ...(!asset ? cashFlows.map((op) => ({ op, symbol: null })) : []),
  ].toSorted(
    (a, b) => b.op.day.localeCompare(a.op.day) || b.op.created_at.localeCompare(a.op.created_at),
  )

  // preventDefault: si no, la "o" se escribiría en el campo que toma el foco.
  useSafeHotkeys("o", () => setEditing("new"), {
    preventDefault: true,
    enabled: (!!asset || rows.length > 0) && editing === null,
  })

  if (!asset && rows.length === 0) return null

  return (
    <div className="flex flex-col gap-1">
      {asset ? (
        editing === "new" ? (
          <OperationForm
            hasDeposits={hasDeposits}
            symbol={asset.symbol}
            assetId={asset.id}
            onClose={close}
          />
        ) : (
          <Button
            variant="secondary"
            onClick={() => setEditing("new")}
            className="mb-2 self-start max-md:h-11"
          >
            <Plus />
            Operación
          </Button>
        )
      ) : editing === "new" ? (
        <OperationForm hasDeposits={false} symbol={null} assetId={null} onClose={close} />
      ) : (
        <Button
          variant="secondary"
          onClick={() => setEditing("new")}
          className="mb-2 self-start max-md:h-11"
        >
          <Plus />
          Depósito
        </Button>
      )}
      <ul className="flex flex-col">
        {rows.map(({ op, symbol }) => (
          <li key={op.id}>
            {editing === op.id ? (
              <OperationForm
                hasDeposits={hasDeposits}
                symbol={symbol}
                assetId={op.asset_id}
                operation={op}
                onClose={close}
                onDelete={() => {
                  close()
                  remove.mutate(op.id)
                }}
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditing(op.id)}
                className={cn(
                  "-mx-3 grid w-[calc(100%+1.5rem)] cursor-pointer grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-lg px-3 py-2 text-left hover:bg-muted active:bg-track",
                  FOCUS,
                )}
              >
                <span className="truncate text-sm">
                  {!asset && symbol && <span className="mr-2 font-mono text-xs">{symbol}</span>}
                  {TYPES[op.type]}
                  {(op.type === "buy" || op.type === "sell") && (
                    <span className="mono ml-2">
                      {units(op.quantity)} × {price(op.price, op.currency)}
                    </span>
                  )}
                </span>
                <span className="mono text-right">{money(netUsd(op), "usd")}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {dayText(op.day)}
                  {op.reason && ` · ${op.reason}`}
                </span>
                {(!op.asset_id || !hasDeposits || op.currency === "COP") && (
                  <span className="mono-dim text-right" title="Tasa de compra">
                    a {curPrefix("cop")}
                    {rate(op.rate)}
                  </span>
                )}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

const CONTROL = "h-9 max-md:h-11"

type NumberField = "quantity" | "price" | "fee" | "rate"

function OperationForm({
  symbol,
  assetId,
  operation,
  hasDeposits,
  onClose,
  onDelete,
}: {
  symbol: string | null
  assetId: string | null
  operation?: Operation
  hasDeposits: boolean
  onClose: () => void
  onDelete?: () => void
}) {
  const cash = assetId === null
  const [confirming, setConfirming] = useState(false)
  const [form, setForm] = useState(() => ({
    type: operation?.type ?? ((cash ? "deposit" : "buy") as Operation["type"]),
    currency: operation?.currency ?? ("USD" as Currency),
    day: operation?.day ?? todayKey(),
    quantity: String(operation?.quantity ?? ""),
    // En dividendo, depósito o retiro, este campo es el monto.
    price: String(operation?.price ?? operation?.amount ?? ""),
    fee: operation?.fee ? String(operation.fee) : "",
    // null = sigue la TRM de `day` hasta que se escriba una. La guardada queda congelada.
    rate: operation ? String(operation.rate) : null,
    reason: operation?.reason ?? "",
  }))
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))
  const trm = useTrm(form.day, form.rate === null)
  const values: Record<NumberField, string> = {
    ...form,
    rate: form.rate ?? String(trm.data ?? ""),
  }
  const save = useSaveOperation()
  const amountOnly = form.type === "dividend" || cash
  // Con depósitos, la tasa de una Operación en dólares sale de ellos: no se pide.
  const inheritsRate = !cash && hasDeposits && form.currency !== "COP"
  const typeChoices = cash ? CASH_TYPES : ASSET_TYPES

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    save.mutate(
      {
        id: operation?.id ?? crypto.randomUUID(),
        create: !operation,
        asset_id: assetId,
        type: form.type,
        currency: form.currency,
        day: form.day,
        quantity: amountOnly ? null : Number(form.quantity),
        price: amountOnly ? null : Number(form.price),
        amount: amountOnly ? Number(form.price) : null,
        fee: Number(form.fee),
        rate: Number(values.rate),
        reason: form.reason.trim() || null,
      },
      { onSuccess: onClose },
    )
  }

  const number = (name: NumberField, label: string, optional?: boolean) => (
    <Field className="gap-1">
      <FieldLabel htmlFor={`operation-${name}`}>{label}</FieldLabel>
      <Input
        id={`operation-${name}`}
        type="number"
        inputMode="decimal"
        step="any"
        // Sólo la comisión y el precio admiten cero; en monto (dividendo/depósito/retiro) debe ser > 0.
        min={optional || (name === "price" && !amountOnly) ? 0 : 0.00000001}
        required={!optional}
        placeholder={optional ? "0" : undefined}
        autoFocus={!operation && (amountOnly ? name === "price" : name === "quantity")}
        value={values[name]}
        onChange={(e) => set({ [name]: e.target.value })}
        className={cn(CONTROL, "font-mono text-sm")}
      />
    </Field>
  )

  return (
    <form
      aria-label="Operación"
      onSubmit={submit}
      onKeyDown={(e) => {
        // El Esc de un Select o de la confirmación (portales) es de ellos, no del formulario.
        if (e.key !== "Escape" || !e.currentTarget.contains(e.target as Node)) return
        e.stopPropagation()
        onClose()
      }}
      className="my-2 flex flex-col gap-4 rounded-lg bg-muted/50 p-4 max-md:p-3"
    >
      <ToggleGroup
        type="single"
        aria-label="Tipo"
        value={form.type}
        onValueChange={(v) => v && set({ type: v as Operation["type"] })}
        className="max-md:h-11"
      >
        {typeChoices.map((value) => (
          <ToggleGroupItem key={value} value={value} className="max-md:h-9">
            {TYPES[value]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <div className="grid grid-cols-2 gap-4 max-md:gap-3 xl:grid-cols-3">
        {!amountOnly && number("quantity", "Cantidad")}
        {number("price", amountOnly ? "Monto" : "Precio")}
        <Field className="gap-1">
          <FieldLabel htmlFor="operation-currency">Moneda</FieldLabel>
          <Select value={form.currency} onValueChange={(v) => set({ currency: v as Currency })}>
            <SelectTrigger
              id="operation-currency"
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
          <FieldLabel htmlFor="operation-day">Fecha</FieldLabel>
          <Input
            id="operation-day"
            type="date"
            required
            max={todayKey()}
            value={form.day}
            onChange={(e) => set({ day: e.target.value })}
            // En pantalla táctil todo el campo abre el calendario; con el ícono, el año se corta.
            className={cn(
              CONTROL,
              "font-mono text-sm max-md:[&::-webkit-calendar-picker-indicator]:hidden",
            )}
          />
        </Field>
        {!(inheritsRate && !trm.isError) && number("rate", "COP por dólar")}
      </div>
      <Input
        value={form.reason}
        onChange={(e) => set({ reason: e.target.value })}
        aria-label="Razón"
        placeholder="¿Por qué?"
        className={CONTROL}
      />
      <div className="flex items-center gap-2">
        {/* Deshabilitado mientras guarda: un doble click crearía la Operación dos veces. */}
        <Button type="submit" disabled={save.isPending || !values.rate} className="max-md:h-11">
          Guardar
        </Button>
        <Button type="button" variant="ghost" onClick={onClose} className="max-md:h-11">
          Cancelar
        </Button>
        {operation && (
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
      {operation && onDelete && (
        <ConfirmDelete
          open={confirming}
          onOpenChange={setConfirming}
          what={
            symbol
              ? `${TYPES[operation.type]} de ${symbol}, ${dayText(operation.day)}`
              : `${TYPES[operation.type]}, ${dayText(operation.day)}`
          }
          onConfirm={onDelete}
        />
      )}
    </form>
  )
}
