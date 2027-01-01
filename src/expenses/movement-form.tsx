import { useState } from "react"
import { ArrowRight, Trash2 } from "lucide-react"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { todayKey } from "@/core/lib/day"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogHeader, DrialogTitle } from "@/core/ui/drialog"
import { Input } from "@/core/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/core/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import type { Account, Movement } from "@/core/types/database"
import { CurrencySelect } from "@/expenses/currency-select"
import { useDeleteMovement, useSaveMovement } from "@/expenses/expenses.api"
import { amountText, parseAmount } from "@/expenses/format"
import { accountOf, categories, defaultCurrency, usualCategory } from "@/expenses/ledger"

export const TYPES: Record<Movement["type"], string> = {
  expense: "Gasto",
  income: "Ingreso",
  transfer: "Transferencia",
}
// Con qué arranca quien todavía no usó ninguna.
const STARTERS = ["Comida", "Mercado", "Transporte", "Casa", "Salud", "Ocio"]
const CHIPS = 6
const NONE = "none"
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
    return {
      type: movement?.type ?? ("expense" as Movement["type"]),
      amount: movement ? amountText(movement.amount) : "",
      currency: movement?.currency ?? account?.currency ?? defaultCurrency(accounts),
      // El id crudo: si su Cuenta se borró, editar el Movimiento no la pierde.
      account: movement?.account_id ?? account?.id ?? null,
      to: movement?.to_account_id ?? null,
      toAmount: movement?.to_amount ? amountText(movement.to_amount) : "",
      category: movement?.category ?? "",
      description: movement?.description ?? "",
      day: movement?.day ?? todayKey(),
    }
  })
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))

  const transfer = form.type === "transfer"
  const from = accounts.find((a) => a.id === form.account)
  const to = accounts.find((a) => a.id === form.to)
  // Entre Cuentas sale en la moneda de la primera; si la otra es distinta, hay que decir cuánto llegó.
  const currency = transfer ? (from?.currency ?? form.currency) : form.currency
  const converts = transfer && !!to && to.currency !== currency
  const amount = parseAmount(form.amount)
  const toAmount = parseAmount(form.toAmount)
  const ready =
    !!amount && (!transfer || (!!from && !!to && from !== to && (!converts || !!toAmount)))

  const used = categories(movements.filter((m) => m.type === form.type))
  const chips = [...new Set([...used, ...(form.type === "expense" ? STARTERS : [])])].slice(
    0,
    CHIPS,
  )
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

  const accountSelect = (
    label: string,
    value: string | null,
    options: Account[],
    onPick: (account: Account | undefined) => void,
    optional = false,
  ) => (
    <Select
      value={value ?? (optional ? NONE : "")}
      onValueChange={(id) => onPick(accounts.find((a) => a.id === id))}
    >
      <SelectTrigger
        aria-label={label}
        className="w-full min-w-0 data-[size=default]:h-9 max-md:data-[size=default]:h-11"
      >
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent position="popper">
        {optional && <SelectItem value={NONE}>Sin cuenta</SelectItem>}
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
      <DrialogContent aria-describedby={undefined} className="max-md:max-h-[92dvh] md:max-w-md">
        <DrialogHeader>
          <DrialogTitle>{movement ? "Editar movimiento" : "Nuevo movimiento"}</DrialogTitle>
        </DrialogHeader>
        <form
          onSubmit={submit}
          className="flex min-h-0 flex-col gap-4 overflow-y-auto p-1 max-md:px-4 max-md:pb-safe-4"
        >
          <ToggleGroup
            type="single"
            aria-label="Tipo"
            value={form.type}
            onValueChange={(type) => type && set({ type: type as Movement["type"] })}
            className="max-md:h-11"
          >
            {(Object.keys(TYPES) as Movement["type"][])
              // Entre Cuentas hacen falta dos.
              .filter((type) => type !== "transfer" || transfer || accounts.length > 1)
              .map((type) => (
                <ToggleGroupItem key={type} value={type} className="max-md:h-9">
                  {TYPES[type]}
                </ToggleGroupItem>
              ))}
          </ToggleGroup>

          <div className="flex items-center gap-2">
            <AmountInput
              label="Monto"
              autoFocus={!movement}
              value={form.amount}
              onChange={(value) => set({ amount: value })}
            />
            {transfer ? (
              <span className="mono-dim">{currency}</span>
            ) : (
              <CurrencySelect value={currency} onChange={(next) => set({ currency: next })} />
            )}
          </div>

          {transfer ? (
            <div className="flex items-center gap-2">
              {accountSelect("Desde", form.account, accounts, (a) => a && set({ account: a.id }))}
              <ArrowRight className="shrink-0 text-muted-foreground" />
              {accountSelect(
                "Hacia",
                form.to,
                accounts.filter((a) => a.id !== form.account),
                (a) => a && set({ to: a.id }),
              )}
            </div>
          ) : (
            accounts.length > 0 &&
            accountSelect(
              "Cuenta",
              form.account,
              accounts,
              (a) =>
                set({
                  account: a?.id ?? null,
                  // Lo ya guardado tiene su moneda: cambiarle la cuenta no la convierte.
                  ...(a && !movement ? { currency: a.currency } : {}),
                }),
              !cardKnown,
            )
          )}
          {converts && (
            <div className="flex items-center gap-2">
              <AmountInput
                label="Monto que llega"
                value={form.toAmount}
                onChange={(value) => set({ toAmount: value })}
              />
              <span className="mono-dim">{to.currency}</span>
            </div>
          )}

          <Input
            aria-label="Descripción"
            placeholder="Descripción"
            value={form.description}
            onChange={(e) => set({ description: e.target.value })}
            onBlur={() => {
              if (form.type === "expense" && !form.category)
                set({ category: usualCategory(form.description, movements) ?? "" })
            }}
            className={CONTROL}
          />

          {!transfer && (
            <div className="flex flex-col gap-2">
              <Input
                aria-label="Categoría"
                placeholder="Categoría"
                value={form.category}
                onChange={(e) => set({ category: e.target.value })}
                className={CONTROL}
              />
              {chips.length > 0 && (
                <div role="group" aria-label="Categorías" className="flex flex-wrap gap-1.5">
                  {chips.map((name) => (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={form.category === name}
                      onClick={() => set({ category: form.category === name ? "" : name })}
                      className="h-8 cursor-pointer rounded-pill bg-muted px-3 text-sm outline-none hover:bg-track focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-primary aria-pressed:text-primary-foreground max-md:h-10"
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <Input
            type="date"
            aria-label="Fecha"
            required
            max={todayKey()}
            value={form.day}
            onChange={(e) => set({ day: e.target.value })}
            className={cn(CONTROL, "font-mono text-sm")}
          />

          <div className="flex items-center gap-2">
            <Button type="submit" disabled={!ready} className="max-md:h-11 max-md:flex-1">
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
                className="ml-auto hover:text-destructive max-md:size-11"
              >
                <Trash2 />
              </Button>
            )}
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
  onChange,
}: {
  label: string
  value: string
  autoFocus?: boolean
  onChange: (value: string) => void
}) {
  return (
    <Input
      aria-label={label}
      placeholder="0"
      inputMode="decimal"
      autoComplete="off"
      autoFocus={autoFocus}
      aria-invalid={(value !== "" && parseAmount(value) === null) || undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      // Muestra cómo se entendió: miles y decimales ya separados.
      onBlur={() => {
        const amount = parseAmount(value)
        if (amount !== null) onChange(amountText(amount))
      }}
      className="h-12 flex-1 font-mono text-2xl tracking-tight md:text-2xl"
    />
  )
}
