import type { Account, Movement } from "@/core/types/database"
import { localCurrency, money } from "@/expenses/format"

// Derivaciones de Gastos (ADR 0034). Cada moneda se suma aparte: octa no convierte.

// Cuánto hay en cada moneda, la más grande no importa: sale en el orden en que aparece.
export type Sums = [currency: string, amount: number][]

function add(sums: Map<string, number>, currency: string, amount: number) {
  sums.set(currency, (sums.get(currency) ?? 0) + amount)
}

// La Cuenta de un Movimiento: la elegida o, si vino de una notificación, la dueña de esa tarjeta.
export function accountOf(
  movement: Pick<Movement, "account_id" | "card">,
  accounts: Account[],
): Account | undefined {
  if (movement.account_id) return accounts.find((a) => a.id === movement.account_id)
  return movement.card ? accounts.find((a) => a.cards.includes(movement.card!)) : undefined
}

// Lo que un Movimiento le suma o le resta a una Cuenta. Una compra en otra moneda queda en la suya.
function effects(movement: Movement, accounts: Account[]) {
  const from = accountOf(movement, accounts)?.id
  const { type, amount, currency } = movement
  if (type !== "transfer")
    return [{ account: from, currency, amount: type === "income" ? amount : -amount }]
  return [
    { account: from, currency, amount: -amount },
    {
      account: movement.to_account_id ?? undefined,
      currency: movement.to_currency ?? currency,
      amount: movement.to_amount ?? amount,
    },
  ]
}

export type Balance = { account: Account; sums: Sums }

export function balances(accounts: Account[], movements: Movement[]): Balance[] {
  const all = new Map(accounts.map((a) => [a.id, new Map([[a.currency, a.initial]])]))
  for (const movement of movements) {
    for (const { account, currency, amount } of effects(movement, accounts)) {
      const sums = account && all.get(account)
      if (sums) add(sums, currency, amount)
    }
  }
  return accounts
    .toSorted((a, b) => a.created_at.localeCompare(b.created_at))
    .map((account) => ({
      account,
      // La moneda de la Cuenta siempre; otra, sólo si quedó algo.
      sums: [...all.get(account.id)!].filter(
        ([currency, n]) => currency === account.currency || Math.abs(n) >= 0.005,
      ),
    }))
}

export type CategorySpend = { category: string | null; amount: number }
export type Spend = { currency: string; spent: number; income: number; categories: CategorySpend[] }

// Lo gastado y lo que entró, por moneda. Una transferencia entre Cuentas no es ninguna de las dos.
export function summary(movements: Movement[]): Spend[] {
  const byCurrency = new Map<
    string,
    { spent: number; income: number; categories: Map<string | null, number>; count: number }
  >()
  for (const { type, currency, amount, category } of movements) {
    if (type === "transfer") continue
    let entry = byCurrency.get(currency)
    if (!entry) {
      entry = { spent: 0, income: 0, categories: new Map(), count: 0 }
      byCurrency.set(currency, entry)
    }
    entry.count += 1
    if (type === "income") entry.income += amount
    else {
      entry.spent += amount
      entry.categories.set(category, (entry.categories.get(category) ?? 0) + amount)
    }
  }
  return [...byCurrency]
    .toSorted(([, a], [, b]) => b.count - a.count)
    .map(([currency, { spent, income, categories: byCategory }]) => ({
      currency,
      spent,
      income,
      categories: [...byCategory]
        .map(([category, amount]) => ({ category, amount }))
        .toSorted((a, b) => b.amount - a.amount),
    }))
}

export type Filter = { account?: string; category?: string | null }

// `category: null` = los gastos sin categoría.
export function matching(movements: Movement[], accounts: Account[], filter: Filter) {
  return movements.filter((m) => {
    if (filter.category !== undefined && (m.type !== "expense" || m.category !== filter.category))
      return false
    if (!filter.account) return true
    return accountOf(m, accounts)?.id === filter.account || m.to_account_id === filter.account
  })
}

// Del más nuevo al más viejo, agrupados por día.
export function byDay(movements: Movement[]): [day: string, movements: Movement[]][] {
  const days = new Map<string, Movement[]>()
  const sorted = movements.toSorted(
    (a, b) => b.day.localeCompare(a.day) || b.created_at.localeCompare(a.created_at),
  )
  for (const m of sorted) days.set(m.day, [...(days.get(m.day) ?? []), m])
  return [...days]
}

// Las categorías ya usadas, las más usadas primero.
export function categories(movements: Movement[]): string[] {
  const uses = new Map<string, number>()
  for (const { category } of movements)
    if (category) uses.set(category, (uses.get(category) ?? 0) + 1)
  return [...uses].toSorted((a, b) => b[1] - a[1]).map(([category]) => category)
}

// La categoría que se le puso la última vez a ese mismo comercio.
export function usualCategory(description: string, movements: Movement[]): string | null {
  const name = description.trim().toLowerCase()
  if (!name) return null
  const same = movements.filter((m) => m.category && m.description.trim().toLowerCase() === name)
  const [last] = byDay(same)
  return last?.[1][0].category ?? null
}

// La moneda en la que arranca lo nuevo: la de la última Cuenta, o la del lugar de quien usa la app.
export const defaultCurrency = (accounts: Account[]) =>
  accounts.toSorted((a, b) => b.created_at.localeCompare(a.created_at))[0]?.currency ??
  localCurrency()

// Activos líquidos consolidados por moneda a partir de las Cuentas.
export function totalByCurrency(rows: Balance[]): Sums {
  const totals = new Map<string, number>()
  for (const { sums } of rows) {
    for (const [currency, amount] of sums) add(totals, currency, amount)
  }
  return [...totals]
}

// Desglose de ingresos por categoría en la moneda elegida.
export function incomeCategories(movements: Movement[], currency: string): CategorySpend[] {
  const byCategory = new Map<string | null, number>()
  for (const { type, currency: cur, amount, category } of movements) {
    if (type !== "income" || cur !== currency) continue
    byCategory.set(category, (byCategory.get(category) ?? 0) + amount)
  }
  return [...byCategory]
    .map(([category, amount]) => ({ category, amount }))
    .toSorted((a, b) => b.amount - a.amount)
}

export type MerchantTotal = {
  name: string
  amount: number
  count: number
  category: string | null
}

// Principales pagos del mes agrupados por comercio/descripción.
export function topMerchants(movements: Movement[], currency: string): MerchantTotal[] {
  const byKey = new Map<string, MerchantTotal>()
  for (const m of movements) {
    if (m.type !== "expense" || m.currency !== currency) continue
    const name = m.description.trim() || m.category || "Sin descripción"
    const key = name.toLowerCase()
    const prev = byKey.get(key)
    if (prev) {
      prev.amount += m.amount
      prev.count += 1
    } else {
      byKey.set(key, { name, amount: m.amount, count: 1, category: m.category })
    }
  }
  return [...byKey.values()].toSorted((a, b) => b.amount - a.amount)
}

// Tasa implícita en una transferencia entre monedas distintas.
export function impliedRate(
  amount: number | null,
  fromCurrency: string,
  toAmount: number | null,
  toCurrency: string,
): string | null {
  if (!amount || !toAmount || amount <= 0 || toAmount <= 0 || fromCurrency === toCurrency)
    return null
  if (amount >= toAmount) return `1 ${toCurrency} ≈ ${money(amount / toAmount, fromCurrency)}`
  return `1 ${fromCurrency} ≈ ${money(toAmount / amount, toCurrency)}`
}

// Impacto proyectado sobre el saldo de la cuenta al crear o editar un movimiento.
export function projectedBalance(
  rows: Balance[],
  accountId: string | null,
  currency: string,
  type: Movement["type"],
  amount: number | null,
  editing: Movement | null,
): { current: number; next: number } | null {
  if (!accountId || !amount || amount <= 0) return null
  const row = rows.find((b) => b.account.id === accountId)
  if (!row) return null
  const current = row.sums.find(([c]) => c === currency)?.[1] ?? 0
  const prevEffect =
    editing && editing.account_id === accountId && editing.currency === currency
      ? editing.type === "income"
        ? editing.amount
        : -editing.amount
      : 0
  const nextEffect = type === "income" ? amount : -amount
  return { current, next: current - prevEffect + nextEffect }
}
