import { useState } from "react"
import { Trash2 } from "lucide-react"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogHeader, DrialogTitle } from "@/core/ui/drialog"
import { Field, FieldLabel } from "@/core/ui/field"
import { Input } from "@/core/ui/input"
import type { Account } from "@/core/types/database"
import { CurrencySelect } from "@/expenses/currency-select"
import { useDeleteAccount, useSaveAccount } from "@/expenses/expenses.api"
import { amountText, parseAmount } from "@/expenses/format"
import { defaultCurrency } from "@/expenses/ledger"
import { CONTROL } from "@/expenses/movement-form"

// Una tarjeta de crédito arranca debiendo: el saldo inicial acepta un menos.
function parseInitial(text: string) {
  const [, minus, digits] = /^\s*([-−]?)(.*)$/su.exec(text)!
  if (!digits.trim()) return minus ? null : 0
  const amount = parseAmount(digits)
  return amount === null ? null : minus && amount > 0 ? -amount : amount
}
const initialText = (n: number) => (n === 0 ? "" : (n < 0 ? "-" : "") + amountText(Math.abs(n)))

export function AccountForm({
  account,
  accounts,
  onClose,
}: {
  account: Account | null
  accounts: Account[]
  onClose: () => void
}) {
  const save = useSaveAccount()
  const remove = useDeleteAccount()
  const [confirming, setConfirming] = useState(false)
  const [form, setForm] = useState(() => ({
    name: account?.name ?? "",
    currency: account?.currency ?? defaultCurrency(accounts),
    initial: initialText(account?.initial ?? 0),
    cards: account?.cards.join(" ") ?? "",
  }))
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))
  const initial = parseInitial(form.initial)
  const cards = form.cards.split(/[\s,;]+/).filter(Boolean)
  const cardsOk = cards.every((c) => /^\d{4}$/.test(c))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (initial === null || !cardsOk || !form.name.trim()) return
    save.mutate({
      id: account?.id ?? crypto.randomUUID(),
      create: !account,
      name: form.name.trim(),
      currency: form.currency,
      initial,
      cards: [...new Set(cards)],
    })
    onClose()
  }

  return (
    <Drialog open onOpenChange={(open) => !open && onClose()}>
      <DrialogContent aria-describedby={undefined} className="md:max-w-md">
        <DrialogHeader>
          <DrialogTitle>{account ? "Editar cuenta" : "Nueva cuenta"}</DrialogTitle>
        </DrialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4 p-1 max-md:px-4 max-md:pb-safe-4">
          <div className="flex items-center gap-2">
            <Input
              aria-label="Nombre"
              placeholder="Banco, efectivo, tarjeta…"
              required
              autoFocus={!account}
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
              className={cn(CONTROL, "flex-1")}
            />
            <CurrencySelect value={form.currency} onChange={(currency) => set({ currency })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field className="gap-1">
              <FieldLabel htmlFor="account-initial">Saldo inicial</FieldLabel>
              <Input
                id="account-initial"
                // `text`: el teclado decimal de Android no tiene el menos de una deuda.
                placeholder="0"
                autoComplete="off"
                aria-invalid={initial === null || undefined}
                value={form.initial}
                onChange={(e) => set({ initial: e.target.value })}
                onBlur={() => initial !== null && set({ initial: initialText(initial) })}
                className={cn(CONTROL, "font-mono text-sm")}
              />
            </Field>
            <Field className="gap-1">
              <FieldLabel htmlFor="account-cards">Últimos 4 de la tarjeta</FieldLabel>
              <Input
                id="account-cards"
                inputMode="numeric"
                placeholder="1234"
                autoComplete="off"
                aria-invalid={!cardsOk || undefined}
                value={form.cards}
                onChange={(e) => set({ cards: e.target.value })}
                className={cn(CONTROL, "font-mono text-sm")}
              />
            </Field>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="submit"
              disabled={initial === null || !cardsOk || !form.name.trim()}
              className="max-md:h-11 max-md:flex-1"
            >
              Guardar
            </Button>
            {account && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Borrar cuenta"
                title="Borrar cuenta"
                onClick={() => setConfirming(true)}
                className="ml-auto hover:text-destructive max-md:size-11"
              >
                <Trash2 />
              </Button>
            )}
          </div>
        </form>
        {account && (
          <ConfirmDelete
            open={confirming}
            onOpenChange={setConfirming}
            what={account.name}
            onConfirm={() => {
              remove.mutate(account.id)
              onClose()
            }}
          />
        )}
      </DrialogContent>
    </Drialog>
  )
}
