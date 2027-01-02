import { useMemo, useState } from "react"
import { ArrowLeftRight, Trash2 } from "lucide-react"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { todayKey } from "@/core/lib/day"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogHeader, DrialogTitle } from "@/core/ui/drialog"
import { Input } from "@/core/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/core/ui/select"
import type { Account, Movement } from "@/core/types/database"
import { CurrencySelect } from "@/expenses/currency-select"
import { useDeleteMovement, useSaveMovement } from "@/expenses/expenses.api"
import { amountText, money, parseAmount } from "@/expenses/format"
import {
  accountOf,
  balances,
  categories,
  defaultCurrency,
  impliedRate,
  projectedBalance,
  usualCategory,
} from "@/expenses/ledger"
import { categoryIcon, FOCUS } from "@/expenses/visuals"

export const TYPES: Record<Movement["type"], string> = {
  expense: "Gasto",
  income: "Ingreso",
  transfer: "Transferencia",
}
// Con qué arranca quien todavía no usó ninguna.
const STARTERS = ["Comida", "Mercado", "Transporte", "Casa", "Salud", "Ocio"]
const INCOME_STARTERS = ["Sueldo", "Freelance", "Intereses", "Reembolso"]
const CHIPS = 6
export const CONTROL = "h-9 max-md:h-11"

export function MovementForm({
  movement,
  accounts,
  movements,
  accountId,
  onClose,
}: {
  movement: Movement | null
  accounts: Account[]
  movements: Movement[]
  // La Cuenta filtrada: lo nuevo va ahí.
  accountId: string | undefined
  onClose: () => void
}) {
  const save = useSaveMovement()
  const remove = useDeleteMovement()
  const [confirming, setConfirming] = useState(false)
  const [form, setForm] = useState(() => {
    const live = (id: string | null | undefined) => accounts.find((a) => a.id === id)
    const last = movements
      .toSorted((a, b) => b.created_at.localeCompare(a.created_at))
      .find((m) => live(m.account_id))
    const account = movement
      ? accountOf(movement, accounts)
      : (live(accountId ?? last?.account_id) ?? accounts[0])
    const fallbackTo = accounts.find((a) => a.id !== account?.id)?.id ?? null
    return {
      type: movement?.type ?? ("expense" as Movement["type"]),
      amount: movement ? amountText(movement.amount) : "",
      currency: movement?.currency ?? account?.currency ?? defaultCurrency(accounts),
      // El id crudo: si su Cuenta se borró, editar el Movimiento no la pierde.
      account: movement?.account_id ?? account?.id ?? null,
      to: movement?.to_account_id ?? fallbackTo,
      toAmount: movement?.to_amount ? amountText(movement.to_amount) : "",
      category: movement?.category ?? "",
      description: movement?.description ?? "",
      day: movement?.day ?? todayKey(),
    }
  })
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))

  const accountBalances = useMemo(() => balances(accounts, movements), [accounts, movements])
  const transfer = form.type === "transfer"
  const from = accounts.find((a) => a.id === form.account)
  const to = accounts.find((a) => a.id === form.to)
  // Entre Cuentas sale en la moneda de la primera; si la otra es distinta, hay que decir cuánto llegó.
  const currency = transfer ? (from?.currency ?? form.currency) : form.currency
  const converts = transfer && !!to && to.currency !== currency
  const amount = parseAmount(form.amount)
  const toAmount = parseAmount(form.toAmount)
  const rate = converts ? impliedRate(amount, currency, toAmount, to.currency) : null
  const impact = !transfer
    ? projectedBalance(accountBalances, form.account, currency, form.type, amount, movement)
    : null
  const ready =
    !!amount && (!transfer || (!!from && !!to && from !== to && (!converts || !!toAmount)))

  const used = categories(movements.filter((m) => m.type === form.type))
  const starters = form.type === "income" ? INCOME_STARTERS : STARTERS
  const chips = [...new Set([...used, ...starters])].slice(0, CHIPS)
  // Un pago cuya tarjeta ya tiene Cuenta no puede quedar sin ninguna: volvería a caer en ésa.
  const card = movement?.card ?? null
  const cardKnown = !!card && accounts.some((a) => a.cards.includes(card))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!amount || !ready) return
    save.mutate({
      id: movement?.id ?? crypto.randomUUID(),
      create: !movement,
      // Sólo elegir otra Cuenta enseña de quién es la tarjeta; editar lo demás no la mueve.
      card: form.account === movement?.account_id ? null : card,
      type: form.type,
      day: form.day,
      amount,
      currency,
      account_id: form.account,
      to_account_id: transfer ? form.to : null,
      to_amount: converts ? toAmount : null,
      to_currency: converts ? to.currency : null,
      category: transfer ? null : form.category.trim() || null,
      description: form.description.trim(),
    })
    onClose()
  }

  const transferSelect = (
    label: string,
    value: string | null,
    options: Account[],
    onPick: (account: Account | undefined) => void,
  ) => (
    <Select value={value ?? ""} onValueChange={(id) => onPick(accounts.find((a) => a.id === id))}>
      <SelectTrigger
        aria-label={label}
        className="w-full min-w-0 data-[size=default]:h-9 max-md:data-[size=default]:h-11"
      >
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent position="popper">
        {options.map((a) => (
          <SelectItem key={a.id} value={a.id}>
            {a.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  return (
    <Drialog open onOpenChange={(open) => !open && onClose()}>
      <DrialogContent
        aria-describedby={undefined}
        className="max-md:max-h-[92dvh] md:max-w-2xl md:p-6"
      >
        <DrialogHeader className="pr-8">
          <DrialogTitle className="sr-only">
            {movement ? "Editar movimiento" : "Nuevo movimiento"}
          </DrialogTitle>
          <div
            role="group"
            aria-label="Tipo"
            className="grid max-w-xs grid-cols-3 gap-1 rounded-xl bg-muted/70 p-1"
          >
            {(Object.keys(TYPES) as Movement["type"][])
              // Entre Cuentas hacen falta dos.
              .filter((type) => type !== "transfer" || transfer || accounts.length > 1)
              .map((type) => (
                <button
                  key={type}
                  type="button"
                  aria-pressed={form.type === type}
                  onClick={() => set({ type })}
                  className={cn(
                    "cursor-pointer rounded-lg py-1.5 text-xs font-medium transition-colors max-md:py-2",
                    form.type === type
                      ? "bg-primary text-primary-foreground shadow-card"
                      : "text-muted-foreground hover:text-foreground",
                    FOCUS,
                  )}
                >
                  {TYPES[type]}
                </button>
              ))}
          </div>
        </DrialogHeader>

        <form
          onSubmit={submit}
          className="grid min-h-0 grid-cols-1 gap-6 overflow-y-auto p-1 max-md:px-4 max-md:pb-safe-4 md:grid-cols-2"
        >
          {/* Izquierda: Monto hero + impacto en saldo + Cuentas */}
          <div className="flex flex-col gap-4">
            <div className="flex flex-col items-center gap-2 rounded-2xl bg-hero px-4 py-6 text-center">
              <div className="flex w-full items-center justify-center gap-2">
                <AmountInput
                  label="Monto"
                  autoFocus={!movement}
                  tone={form.type === "income" ? "income" : "default"}
                  value={form.amount}
                  onChange={(value) => set({ amount: value })}
                />
                {transfer ? (
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">
                    {currency}
                  </span>
                ) : (
                  <CurrencySelect value={currency} onChange={(next) => set({ currency: next })} />
                )}
              </div>

              {impact && from && (
                <span className="font-mono text-2xs text-muted-foreground tabular-nums">
                  {from.name}: {money(impact.current, currency)} →{" "}
                  <span className={cn(impact.next < 0 ? "text-destructive" : "text-fg-secondary")}>
                    {money(impact.next, currency)}
                  </span>
                </span>
              )}

              {converts && (
                <div className="mt-1 flex w-full flex-col gap-1 border-t border-border/60 pt-3 text-left">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">Llega</span>
                    <AmountInput
                      label="Monto que llega"
                      compact
                      value={form.toAmount}
                      onChange={(value) => set({ toAmount: value })}
                    />
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">
                      {to.currency}
                    </span>
                  </div>
                  {rate && (
                    <span className="font-mono text-2xs text-muted-foreground tabular-nums">
                      {rate}
                    </span>
                  )}
                </div>
              )}
            </div>

            {transfer ? (
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                {transferSelect(
                  "Desde",
                  form.account,
                  accounts,
                  (a) => a && set({ account: a.id }),
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Invertir cuentas"
                  disabled={!form.account || !form.to}
                  onClick={() =>
                    set({
                      account: form.to,
                      to: form.account,
                      amount: form.toAmount || form.amount,
                      toAmount: form.amount,
                    })
                  }
                >
                  <ArrowLeftRight className="size-3.5" />
                </Button>
                {transferSelect(
                  "Hacia",
                  form.to,
                  accounts.filter((a) => a.id !== form.account),
                  (a) => a && set({ to: a.id }),
                )}
              </div>
            ) : (
              accounts.length > 0 && (
                <div role="group" aria-label="Cuenta" className="flex flex-wrap gap-1.5">
                  {accounts.map((a) => {
                    const active = form.account === a.id
                    return (
                      <button
                        key={a.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          if (active && cardKnown) return
                          set({
                            account: active ? null : a.id,
                            // Lo ya guardado tiene su moneda: cambiarle la cuenta no la convierte.
                            ...(!active && !movement ? { currency: a.currency } : {}),
                          })
                        }}
                        className={cn(
                          "cursor-pointer rounded-pill px-3 py-1.5 text-xs transition-colors max-md:h-10 max-md:px-3.5",
                          active
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-fg-secondary hover:bg-track hover:text-foreground",
                          FOCUS,
                        )}
                      >
                        {a.name}
                      </button>
                    )
                  })}
                </div>
              )
            )}
          </div>

          {/* Derecha: Descripción, Fecha, Categorías, Guardar */}
          <div className="flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-3">
              <Input
                aria-label="Descripción"
                placeholder="Descripción"
                value={form.description}
                onChange={(e) => set({ description: e.target.value })}
                onBlur={() => {
                  if (!transfer && !form.category)
                    set({ category: usualCategory(form.description, movements) ?? "" })
                }}
                className={CONTROL}
              />

              <Input
                type="date"
                aria-label="Fecha"
                required
                max={todayKey()}
                value={form.day}
                onChange={(e) => set({ day: e.target.value })}
                className={cn(CONTROL, "font-mono text-xs")}
              />

              {!transfer && (
                <div className="flex flex-col gap-2 pt-1">
                  {chips.length > 0 && (
                    <div role="group" aria-label="Categorías" className="flex flex-wrap gap-1.5">
                      {chips.map((name) => {
                        const Icon = categoryIcon(name, form.type)
                        const active = form.category === name
                        return (
                          <button
                            key={name}
                            type="button"
                            aria-pressed={active}
                            onClick={() => set({ category: active ? "" : name })}
                            className={cn(
                              "inline-flex cursor-pointer items-center gap-1.5 rounded-pill px-2.5 py-1 text-xs transition-colors max-md:h-10 max-md:px-3",
                              active
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-fg-secondary hover:bg-track hover:text-foreground",
                              FOCUS,
                            )}
                          >
                            <Icon className="size-3" />
                            {name}
                          </button>
                        )
                      })}
                    </div>
                  )}
                  <Input
                    aria-label="Categoría"
                    placeholder="Otra categoría…"
                    value={form.category}
                    onChange={(e) => set({ category: e.target.value })}
                    className={cn(CONTROL, "text-xs")}
                  />
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-2">
              <Button type="submit" disabled={!ready} className="flex-1 max-md:h-11">
                Guardar
              </Button>
              {movement && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Borrar movimiento"
                  title="Borrar movimiento"
                  onClick={() => setConfirming(true)}
                  className="hover:text-destructive max-md:size-11"
                >
                  <Trash2 />
                </Button>
              )}
            </div>
          </div>
        </form>

        {movement && (
          <ConfirmDelete
            open={confirming}
            onOpenChange={setConfirming}
            what={movement.description || TYPES[movement.type]}
            onConfirm={() => {
              remove.mutate(movement.id)
              onClose()
            }}
          />
        )}
      </DrialogContent>
    </Drialog>
  )
}

// Texto y no `number`: en un campo numérico, "25.000" son veinticinco.
function AmountInput({
  label,
  value,
  autoFocus,
  compact,
  tone = "default",
  onChange,
}: {
  label: string
  value: string
  autoFocus?: boolean
  compact?: boolean
  tone?: "default" | "income"
  onChange: (value: string) => void
}) {
  const invalid = value !== "" && parseAmount(value) === null
  return (
    <input
      type="text"
      aria-label={label}
      placeholder="0"
      inputMode="decimal"
      autoComplete="off"
      autoFocus={autoFocus}
      aria-invalid={invalid || undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      // Muestra cómo se entendió: miles y decimales ya separados.
      onBlur={() => {
        const amount = parseAmount(value)
        if (amount !== null) onChange(amountText(amount))
      }}
      className={cn(
        "w-full min-w-0 bg-transparent font-mono tracking-tight tabular-nums outline-none placeholder:text-muted-foreground/25",
        compact ? "text-left text-lg" : "text-center text-3xl sm:text-4xl",
        invalid && "text-destructive",
        !invalid && tone === "income" && "text-signal",
      )}
      style={compact ? undefined : { fontWeight: "var(--stat-weight)" }}
    />
  )
}
