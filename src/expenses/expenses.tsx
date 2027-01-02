import { useMemo, useState } from "react"
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  SmartphoneNfc,
  X,
} from "lucide-react"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { useToday } from "@/core/lib/day"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/ui/popover"
import { Skeleton } from "@/core/ui/skeleton"
import type { Account, Movement } from "@/core/types/database"
import { AccountForm } from "@/expenses/account-form"
import { useLedger } from "@/expenses/expenses.api"
import { dayText, money, monthText, shiftMonth } from "@/expenses/format"
import {
  accountOf,
  balances,
  byDay,
  categories,
  incomeCategories,
  summary,
  topMerchants,
  totalByCurrency,
  type Balance,
} from "@/expenses/ledger"
import { MovementForm, TYPES } from "@/expenses/movement-form"
import {
  accountIcon,
  CategoryDonut,
  categoryIcon,
  FOCUS,
  NO_CATEGORY,
  splitMoney,
} from "@/expenses/visuals"
import { WalletConnect } from "@/expenses/wallet-connect"

type Dialog =
  | { kind: "movement"; movement: Movement | null }
  | { kind: "account"; account: Account | null }

function toggleIn<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value]
}

export function Expenses() {
  const { data } = useLedger()
  const thisMonth = useToday().slice(0, 7)
  // null = el mes en curso, también cuando cambia con la app abierta.
  const [picked, setPicked] = useState<string | null>(null)
  const month = picked ?? thisMonth
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([])
  const [selectedCategories, setSelectedCategories] = useState<string[]>([])
  const [selectedTypes, setSelectedTypes] = useState<Movement["type"][]>([])
  const [query, setQuery] = useState("")
  const [dialog, setDialog] = useState<Dialog | null>(null)

  const close = () => setDialog(null)
  const add = () => setDialog({ kind: "movement", movement: null })

  const go = (by: number) => {
    const next = shiftMonth(month, by)
    if (next > thisMonth) return
    setPicked(next === thisMonth ? null : next)
    setSelectedCategories([])
  }

  // Las flechas sobre un grupo de botones son suyas (preventDefault).
  const arrows = {
    preventDefault: true,
    enabled: !!data,
    ignoreEventWhen: (e: KeyboardEvent) => e.defaultPrevented,
  }
  useSafeHotkeys("n", add, { preventDefault: true, enabled: !!data })
  useSafeHotkeys("left", () => go(-1), arrows)
  useSafeHotkeys("right", () => go(1), arrows)

  const accounts = data?.accounts ?? []
  const movements = data?.movements ?? []
  const empty = !!data && accounts.length === 0 && movements.length === 0
  // Filtrar por una Cuenta que se acaba de borrar dejaría la lista vacía sin decir por qué.
  const liveSelectedAccounts = selectedAccounts.filter((id) => accounts.some((a) => a.id === id))

  return (
    <div className="fade-in mx-auto max-w-shell px-4 pt-9 pb-16 max-md:pt-3 sm:px-8">
      {!data ? (
        <>
          <header className="mb-6 flex min-h-9 items-center gap-2 max-md:mb-4">
            <h1 className="mr-auto text-2xl font-semibold tracking-tight max-md:text-xl">Gastos</h1>
          </header>
          <Loading />
        </>
      ) : empty ? (
        <>
          <header className="mb-6 flex min-h-9 items-center gap-2 max-md:mb-4">
            <h1 className="mr-auto text-2xl font-semibold tracking-tight max-md:text-xl">Gastos</h1>
          </header>
          <div className="flex min-h-[calc(100dvh-16rem)] flex-col items-center justify-center gap-6 text-center">
            <h2 className="text-2xl font-light tracking-tight">¿En qué se te va la plata?</h2>
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="lg" onClick={add} className="max-md:h-11">
                <Plus />
                Movimiento
              </Button>
              <Button
                variant="ghost"
                size="lg"
                onClick={() => setDialog({ kind: "account", account: null })}
                className="max-md:h-11"
              >
                <Plus />
                Cuenta
              </Button>
            </div>
            <div className="w-full max-w-xs">
              <WalletConnect />
            </div>
          </div>
        </>
      ) : (
        <Dashboard
          month={month}
          last={month === thisMonth}
          accounts={accounts}
          movements={movements}
          selectedAccounts={liveSelectedAccounts}
          selectedCategories={selectedCategories}
          selectedTypes={selectedTypes}
          query={query}
          onToggleAccount={(id) => setSelectedAccounts((prev) => toggleIn(prev, id))}
          onClearAccounts={() => setSelectedAccounts([])}
          onToggleCategory={(cat) => setSelectedCategories((prev) => toggleIn(prev, cat))}
          onClearCategories={() => setSelectedCategories([])}
          onToggleType={(type) => setSelectedTypes((prev) => toggleIn(prev, type))}
          onQuery={setQuery}
          onClearAll={() => {
            setSelectedAccounts([])
            setSelectedCategories([])
            setSelectedTypes([])
            setQuery("")
          }}
          onGo={go}
          onOpen={setDialog}
        />
      )}

      {dialog?.kind === "movement" && (
        <MovementForm
          movement={dialog.movement}
          accounts={accounts}
          movements={movements}
          accountId={liveSelectedAccounts.length === 1 ? liveSelectedAccounts[0] : undefined}
          onClose={close}
        />
      )}
      {dialog?.kind === "account" && (
        <AccountForm account={dialog.account} accounts={accounts} onClose={close} />
      )}
    </div>
  )
}

function Dashboard({
  month,
  last,
  accounts,
  movements,
  selectedAccounts,
  selectedCategories,
  selectedTypes,
  query,
  onToggleAccount,
  onClearAccounts,
  onToggleCategory,
  onClearCategories,
  onToggleType,
  onQuery,
  onClearAll,
  onGo,
  onOpen,
}: {
  month: string
  last: boolean
  accounts: Account[]
  movements: Movement[]
  selectedAccounts: string[]
  selectedCategories: string[]
  selectedTypes: Movement["type"][]
  query: string
  onToggleAccount: (id: string) => void
  onClearAccounts: () => void
  onToggleCategory: (category: string) => void
  onClearCategories: () => void
  onToggleType: (type: Movement["type"]) => void
  onQuery: (q: string) => void
  onClearAll: () => void
  onGo: (by: number) => void
  onOpen: (dialog: Dialog) => void
}) {
  const [selectedCurrency, setSelectedCurrency] = useState<string | null>(null)
  const [breakdownKind, setBreakdownKind] = useState<"expense" | "income">("expense")

  const accountBalances = useMemo(() => balances(accounts, movements), [accounts, movements])
  const totals = useMemo(() => totalByCurrency(accountBalances), [accountBalances])

  const ofMonth = useMemo(
    () => movements.filter((m) => m.day.startsWith(month)),
    [movements, month],
  )

  const monthByAccounts = useMemo(() => {
    if (selectedAccounts.length === 0) return ofMonth
    return ofMonth.filter((m) => {
      const accId = accountOf(m, accounts)?.id
      return (
        (accId && selectedAccounts.includes(accId)) ||
        (m.to_account_id && selectedAccounts.includes(m.to_account_id))
      )
    })
  }, [ofMonth, accounts, selectedAccounts])

  const spends = useMemo(() => summary(monthByAccounts), [monthByAccounts])

  const currencies = useMemo(() => {
    const set = new Set<string>([...totals.map(([c]) => c), ...spends.map((s) => s.currency)])
    return [...set]
  }, [totals, spends])

  const currency =
    selectedCurrency && currencies.includes(selectedCurrency)
      ? selectedCurrency
      : (currencies[0] ?? "COP")

  const primaryTotal = totals.find(([c]) => c === currency) ?? totals[0]
  const secondaryTotals = primaryTotal ? totals.filter(([c]) => c !== primaryTotal[0]) : []
  const activeSpend = spends.find((s) => s.currency === currency)
  const income = activeSpend?.income ?? 0
  const spent = activeSpend?.spent ?? 0
  const net = income - spent
  const savingsRate = income > 0 ? Math.round((net / income) * 100) : null
  const maxFlow = Math.max(income, spent, 1)

  const breakdownRows = useMemo(() => {
    if (breakdownKind === "expense") return activeSpend?.categories ?? []
    return incomeCategories(monthByAccounts, currency)
  }, [breakdownKind, activeSpend, monthByAccounts, currency])

  const merchants = useMemo(
    () => topMerchants(monthByAccounts, currency),
    [monthByAccounts, currency],
  )

  const monthTransfers = useMemo(
    () => monthByAccounts.filter((m) => m.type === "transfer" && m.currency === currency),
    [monthByAccounts, currency],
  )
  const transferTotal = monthTransfers.reduce((sum, m) => sum + m.amount, 0)

  const allCategories = useMemo(() => categories(movements), [movements])

  const filteredMovements = useMemo(() => {
    const q = query.trim().toLowerCase()
    return monthByAccounts.filter((m) => {
      if (selectedTypes.length > 0 && !selectedTypes.includes(m.type)) return false
      if (selectedCategories.length > 0) {
        const cat = m.category ?? NO_CATEGORY
        if (m.type === "transfer" || !selectedCategories.includes(cat)) return false
      }
      if (q) {
        const accName = accountOf(m, accounts)?.name ?? ""
        const hay = `${m.description} ${m.category ?? ""} ${accName}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [monthByAccounts, accounts, selectedTypes, selectedCategories, query])

  const days = useMemo(() => byDay(filteredMovements), [filteredMovements])
  const filterCount = selectedAccounts.length + selectedTypes.length + selectedCategories.length

  const chips: { key: string; label: string; onRemove: () => void }[] = [
    ...selectedAccounts.map((id) => ({
      key: `acc:${id}`,
      label: accounts.find((a) => a.id === id)?.name ?? id,
      onRemove: () => onToggleAccount(id),
    })),
    ...selectedTypes.map((type) => ({
      key: `type:${type}`,
      label: TYPES[type],
      onRemove: () => onToggleType(type),
    })),
    ...selectedCategories.map((cat) => ({
      key: `cat:${cat}`,
      label: cat,
      onRemove: () => onToggleCategory(cat),
    })),
  ]

  return (
    <>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 max-md:mb-4 md:pr-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight max-md:text-xl">Gastos</h1>

          <div className="inline-flex items-center gap-0.5 rounded-pill bg-card px-1 py-0.5 shadow-card">
            <button
              type="button"
              aria-label="Mes anterior"
              onClick={() => onGo(-1)}
              className={cn(
                "grid size-6 cursor-pointer place-items-center rounded-pill text-muted-foreground hover:bg-muted hover:text-foreground max-md:size-9",
                FOCUS,
              )}
            >
              <ChevronLeft className="size-3.5" />
            </button>
            <span
              className="min-w-28 px-2 text-center text-xs font-medium capitalize"
              aria-live="polite"
            >
              {monthText(month)}
            </span>
            <button
              type="button"
              aria-label="Mes siguiente"
              disabled={last}
              onClick={() => onGo(1)}
              className={cn(
                "grid size-6 cursor-pointer place-items-center rounded-pill text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35 max-md:size-9",
                FOCUS,
              )}
            >
              <ChevronRight className="size-3.5" />
            </button>
          </div>

          {currencies.length > 1 && (
            <div className="inline-flex rounded-pill bg-card p-0.5 shadow-card">
              {currencies.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSelectedCurrency(c)}
                  className={cn(
                    "cursor-pointer rounded-pill px-2.5 py-0.5 font-mono text-2xs transition-colors",
                    currency === c
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                    FOCUS,
                  )}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            aria-label="Nueva cuenta"
            onClick={() => onOpen({ kind: "account", account: null })}
            className="max-md:h-11"
          >
            <Plus />
            Cuenta
          </Button>
          <Button
            onClick={() => onOpen({ kind: "movement", movement: null })}
            className="max-md:h-11"
          >
            <Plus />
            Movimiento
          </Button>
        </div>
      </header>

      <div className="flex flex-col gap-5">
        {/* Fila superior compacta: Activos líquidos + Cuentas */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="@container flex flex-col justify-between gap-5 rounded-2xl bg-hero p-6 shadow-hero max-md:p-5 lg:col-span-6">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-2xs font-medium tracking-[0.18em] text-muted-foreground uppercase">
                  {primaryTotal ? "Activos líquidos" : "Flujo del mes"}
                </span>
                {savingsRate !== null && (
                  <span
                    className={cn(
                      "shrink-0 rounded-pill bg-muted px-2.5 py-0.5 font-mono text-2xs tabular-nums",
                      savingsRate >= 0 ? "text-signal" : "text-destructive",
                    )}
                  >
                    {savingsRate >= 0
                      ? `${savingsRate}% ahorrado`
                      : `${Math.abs(savingsRate)}% déficit`}
                  </span>
                )}
              </div>

              {primaryTotal ? (
                <div className="flex flex-col gap-1">
                  {(() => {
                    const { whole, decimal } = splitMoney(primaryTotal[1], primaryTotal[0])
                    return (
                      <p
                        className="truncate font-mono text-[length:min(var(--text-3xl),9.5cqw)] leading-none tracking-tight tabular-nums"
                        style={{ fontWeight: "var(--stat-weight)" }}
                      >
                        <span>{whole}</span>
                        {decimal && (
                          <span className="text-xl text-muted-foreground">{decimal}</span>
                        )}
                      </p>
                    )
                  })()}
                  {secondaryTotals.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                      {secondaryTotals.map(([c, amt]) => (
                        <span key={c}>+ {money(amt, c)}</span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p
                  className="truncate font-mono text-[length:min(var(--text-3xl),9.5cqw)] leading-none tracking-tight tabular-nums"
                  style={{ fontWeight: "var(--stat-weight)" }}
                >
                  {money(spent, currency)}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-3 border-t border-border/60 pt-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="min-w-0">
                  <span className="block text-2xs text-muted-foreground">Ingresos</span>
                  <span className="mt-0.5 block truncate font-mono text-sm text-signal tabular-nums">
                    +{money(income, currency)}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="block text-2xs text-muted-foreground">Gastos</span>
                  <span className="mt-0.5 block truncate font-mono text-sm tabular-nums">
                    {money(spent, currency)}
                  </span>
                </div>
                <div className="min-w-0 text-right">
                  <span className="block text-2xs text-muted-foreground">Flujo neto</span>
                  <span
                    className={cn(
                      "mt-0.5 block truncate font-mono text-sm tabular-nums",
                      net > 0
                        ? "text-signal"
                        : net < 0
                          ? "text-destructive"
                          : "text-muted-foreground",
                    )}
                  >
                    {net > 0 ? "+" : ""}
                    {money(net, currency)}
                  </span>
                </div>
              </div>

              <div aria-hidden className="flex flex-col gap-1.5">
                <div className="h-1.5 w-full overflow-hidden rounded-xs bg-track">
                  <div
                    className="h-full rounded-xs bg-signal transition-all"
                    style={{ width: `${income > 0 ? Math.max(4, (income / maxFlow) * 100) : 0}%` }}
                  />
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-xs bg-track">
                  <div
                    className="h-full rounded-xs bg-foreground/85 transition-all"
                    style={{ width: `${spent > 0 ? Math.max(4, (spent / maxFlow) * 100) : 0}%` }}
                  />
                </div>
              </div>
            </div>
          </section>

          <AccountsPanel
            rows={accountBalances}
            selectedAccounts={selectedAccounts}
            onToggle={onToggleAccount}
            onClear={onClearAccounts}
            onOpen={(account) => onOpen({ kind: "account", account })}
          />
        </div>

        {/* Fila inferior: Categorías + Principales pagos (4 cols) | Actividad (8 cols) */}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <div className="flex flex-col gap-5 lg:col-span-4">
            <section className="flex flex-col gap-5 rounded-2xl bg-card p-6 shadow-card max-md:p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-pill bg-muted p-0.5">
                  {(
                    [
                      ["expense", "Gastos"],
                      ["income", "Ingresos"],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={breakdownKind === k}
                      onClick={() => setBreakdownKind(k)}
                      className={cn(
                        "cursor-pointer rounded-pill px-2.5 py-0.5 text-2xs transition-colors",
                        breakdownKind === k
                          ? "bg-card text-foreground shadow-card"
                          : "text-muted-foreground hover:text-foreground",
                        FOCUS,
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {selectedCategories.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearCategories}
                    className="cursor-pointer text-2xs text-muted-foreground hover:text-foreground"
                  >
                    Todas
                  </button>
                )}
              </div>

              {breakdownRows.length > 0 ? (
                <CategoryDonut
                  rows={breakdownRows}
                  currency={currency}
                  kind={breakdownKind}
                  selectedCategories={selectedCategories}
                  onToggle={onToggleCategory}
                />
              ) : (
                <p className="py-6 text-center text-xs text-muted-foreground">Sin movimientos</p>
              )}
            </section>

            {(merchants.length > 0 || monthTransfers.length > 0) && (
              <section className="flex flex-col gap-4 rounded-2xl bg-card p-6 shadow-card max-md:p-5">
                <div className="flex items-center justify-between">
                  <span className="eyebrow">Principales pagos</span>
                  <span className="font-mono text-2xs text-muted-foreground tabular-nums">
                    {merchants.length}
                  </span>
                </div>

                {merchants.length > 0 && (
                  <ul className="flex flex-col gap-2.5">
                    {merchants.slice(0, 4).map((item) => {
                      const Icon = categoryIcon(item.category, "expense")
                      return (
                        <li key={item.name} className="flex items-center gap-2.5 text-xs">
                          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-fg-secondary">
                            <Icon className="size-3.5" />
                          </span>
                          <span className="min-w-0 flex-1 truncate">{item.name}</span>
                          {item.count > 1 && (
                            <span className="shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
                              {item.count}×
                            </span>
                          )}
                          <span className="shrink-0 font-mono text-fg-secondary tabular-nums whitespace-nowrap">
                            {money(item.amount, currency)}
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                )}

                {monthTransfers.length > 0 && (
                  <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3.5 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <ArrowLeftRight className="size-3.5" />
                      Transferencias ({monthTransfers.length})
                    </span>
                    <span className="font-mono text-fg-secondary tabular-nums">
                      {money(transferTotal, currency)}
                    </span>
                  </div>
                )}
              </section>
            )}
          </div>

          <section className="flex flex-col gap-4 rounded-2xl bg-card p-6 shadow-card max-md:p-5 lg:col-span-8">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="flex min-w-44 flex-1 items-center gap-2.5 rounded-xl bg-muted/60 px-3.5 py-2">
                <Search className="size-3.5 shrink-0 text-muted-foreground" />
                <input
                  type="text"
                  aria-label="Buscar movimientos"
                  placeholder="Buscar comercio, categoría o cuenta…"
                  value={query}
                  onChange={(e) => onQuery(e.target.value)}
                  className="w-full bg-transparent text-xs outline-none placeholder:text-muted-foreground/60"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Limpiar búsqueda"
                    onClick={() => onQuery("")}
                    className="cursor-pointer text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </label>

              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="secondary"
                    size="sm"
                    className={cn(
                      "h-8 gap-1.5 rounded-xl px-3 text-xs max-md:h-10",
                      filterCount > 0 && "text-signal",
                    )}
                  >
                    <SlidersHorizontal className="size-3.5" />
                    Filtros
                    {filterCount > 0 && (
                      <span className="font-mono text-2xs tabular-nums">({filterCount})</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-72 p-4">
                  <div className="mb-4">
                    <p className="mb-2 text-2xs font-medium tracking-[0.16em] text-muted-foreground uppercase">
                      Tipo
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(TYPES) as Movement["type"][]).map((type) => {
                        const active = selectedTypes.includes(type)
                        return (
                          <button
                            key={type}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onToggleType(type)}
                            className={cn(
                              "cursor-pointer rounded-pill px-2.5 py-1 text-xs transition-colors",
                              active
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-fg-secondary hover:bg-track",
                              FOCUS,
                            )}
                          >
                            {TYPES[type]}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {allCategories.length > 0 && (
                    <div className="mb-3">
                      <p className="mb-2 text-2xs font-medium tracking-[0.16em] text-muted-foreground uppercase">
                        Categoría
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {allCategories.slice(0, 8).map((cat) => {
                          const active = selectedCategories.includes(cat)
                          return (
                            <button
                              key={cat}
                              type="button"
                              aria-pressed={active}
                              onClick={() => onToggleCategory(cat)}
                              className={cn(
                                "cursor-pointer rounded-pill px-2.5 py-1 text-xs transition-colors",
                                active
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-muted text-fg-secondary hover:bg-track",
                                FOCUS,
                              )}
                            >
                              {cat}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  {filterCount > 0 && (
                    <button
                      type="button"
                      onClick={onClearAll}
                      className="w-full cursor-pointer border-t border-border/60 pt-2.5 text-center text-xs text-muted-foreground hover:text-foreground"
                    >
                      Limpiar filtros
                    </button>
                  )}
                </PopoverContent>
              </Popover>
            </div>

            {chips.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {chips.map((chip) => (
                  <span
                    key={chip.key}
                    className="inline-flex items-center gap-1 rounded-pill bg-muted px-2.5 py-0.5 text-2xs"
                  >
                    <span className="max-w-32 truncate">{chip.label}</span>
                    <button
                      type="button"
                      aria-label={`Quitar ${chip.label}`}
                      onClick={chip.onRemove}
                      className="cursor-pointer text-muted-foreground hover:text-foreground"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
                {chips.length >= 2 && (
                  <button
                    type="button"
                    onClick={onClearAll}
                    className="cursor-pointer text-2xs text-muted-foreground hover:text-foreground"
                  >
                    Limpiar todo
                  </button>
                )}
              </div>
            )}

            {days.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Sin movimientos</p>
            ) : (
              <div className="flex flex-col gap-5">
                {days.map(([day, list]) => (
                  <section key={day} aria-label={dayText(day)} className="flex flex-col gap-1.5">
                    <header className="flex items-center gap-3">
                      <h3 className="text-2xs font-medium tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase">
                        {dayText(day)}
                      </h3>
                      <hr className="flex-1 border-border/50" />
                    </header>

                    <ul className="-mx-2 flex flex-col gap-0.5">
                      {list.map((movement) => (
                        <li key={movement.id}>
                          <MovementRow
                            movement={movement}
                            accounts={accounts}
                            onOpen={() => onOpen({ kind: "movement", movement })}
                          />
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  )
}

function AccountsPanel({
  rows,
  selectedAccounts,
  onToggle,
  onClear,
  onOpen,
}: {
  rows: Balance[]
  selectedAccounts: string[]
  onToggle: (id: string) => void
  onClear: () => void
  onOpen: (account: Account | null) => void
}) {
  return (
    <section className="flex flex-col justify-between gap-3.5 rounded-2xl bg-card p-5 shadow-card lg:col-span-6">
      <div className="flex items-center justify-between">
        <span className="text-2xs font-medium tracking-[0.18em] text-muted-foreground uppercase">
          Cuentas{rows.length > 0 ? ` · ${rows.length}` : ""}
        </span>
        {selectedAccounts.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="cursor-pointer text-2xs text-muted-foreground hover:text-foreground"
          >
            Ver todas
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <button
          type="button"
          onClick={() => onOpen(null)}
          className={cn(
            "hatch flex min-h-24 cursor-pointer items-center justify-center gap-2 rounded-xl text-xs font-medium text-muted-foreground transition-colors hover:text-foreground",
            FOCUS,
          )}
        >
          <Plus className="size-4" />
          Agregar cuenta
        </button>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            {rows.slice(0, 4).map(({ account, sums }) => {
              const selected = selectedAccounts.includes(account.id)
              const Icon = accountIcon(account.name, account.cards)
              const { whole, decimal } = splitMoney(sums[0][1], sums[0][0])
              return (
                <div
                  key={account.id}
                  className={cn(
                    "group relative flex min-w-0 flex-col justify-between rounded-xl bg-muted/55 p-3.5 transition-all hover:bg-muted",
                    selected && "bg-hero ring-1 ring-foreground/45",
                  )}
                >
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onToggle(account.id)}
                    className={cn(
                      "flex min-w-0 flex-1 cursor-pointer flex-col items-start gap-3 text-left max-md:min-h-16",
                      FOCUS,
                    )}
                  >
                    <span className="flex w-full items-center gap-2 pr-5">
                      <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 truncate text-xs font-medium">{account.name}</span>
                    </span>
                    <span className="flex w-full items-baseline justify-between gap-2 font-mono text-sm tabular-nums">
                      <span
                        className={cn("min-w-0 truncate", sums[0][1] < 0 && "text-destructive")}
                      >
                        {whole}
                        {decimal && <span className="text-2xs opacity-65">{decimal}</span>}
                      </span>
                      <span className="shrink-0 text-2xs text-muted-foreground">
                        {account.cards.length > 0 ? `··${account.cards[0]}` : account.currency}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Editar ${account.name}`}
                    title="Editar"
                    onClick={() => onOpen(account)}
                    className={cn(
                      "absolute top-2.5 right-2.5 grid size-6 cursor-pointer place-items-center rounded-pill text-muted-foreground opacity-0 transition-opacity hover:bg-card hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 max-md:size-9 max-md:opacity-70",
                      FOCUS,
                    )}
                  >
                    <Pencil className="size-3" />
                  </button>
                </div>
              )
            })}
          </div>

          {rows.length > 4 && (
            <div className="flex flex-wrap gap-1.5">
              {rows.slice(4).map(({ account, sums }) => {
                const selected = selectedAccounts.includes(account.id)
                return (
                  <div key={account.id} className="inline-flex items-center gap-0.5">
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onToggle(account.id)}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-pill bg-muted/60 px-2.5 py-1 text-2xs hover:bg-muted",
                        selected && "bg-primary text-primary-foreground",
                        FOCUS,
                      )}
                    >
                      <span className="max-w-28 truncate">{account.name}</span>
                      <span className="font-mono opacity-75 tabular-nums">
                        {money(sums[0][1], sums[0][0])}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Editar ${account.name}`}
                      onClick={() => onOpen(account)}
                      className={cn(
                        "grid size-6 cursor-pointer place-items-center rounded-pill text-muted-foreground hover:bg-muted hover:text-foreground",
                        FOCUS,
                      )}
                    >
                      <Pencil className="size-3" />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}

      <WalletConnect />
    </section>
  )
}

function MovementRow({
  movement: m,
  accounts,
  onOpen,
}: {
  movement: Movement
  accounts: Account[]
  onOpen: () => void
}) {
  const Icon = categoryIcon(m.category, m.type)
  const account = accountOf(m, accounts)
  const to = accounts.find((a) => a.id === m.to_account_id)
  const title = m.description || m.category || TYPES[m.type]
  const detail = [
    m.type === "transfer"
      ? [account?.name, to?.name].filter(Boolean).join(" → ")
      : // Con Cuentas creadas, a éste le falta una; con la tarjeta se sabe cuál.
        (account?.name ??
        (accounts.length > 0 ? `Sin cuenta${m.card ? ` ··${m.card}` : ""}` : null)),
    title === m.category ? null : m.category,
  ]
    .filter(Boolean)
    .join(" · ")

  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-muted/50 active:bg-track max-md:min-h-12",
        FOCUS,
      )}
    >
      <span
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-fg-secondary",
          m.type === "income" && "text-signal",
        )}
      >
        <Icon className="size-3.5" />
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-sm">{title}</span>
        {detail && <span className="truncate text-xs text-muted-foreground">{detail}</span>}
      </span>
      {m.capture_key && (
        <SmartphoneNfc
          role="img"
          aria-label="Desde Google Wallet"
          className="size-3.5 shrink-0 text-muted-foreground"
        />
      )}
      <span
        className={cn(
          "shrink-0 font-mono text-sm tabular-nums whitespace-nowrap",
          m.type === "income" && "text-signal",
          m.type === "transfer" && "text-muted-foreground",
        )}
      >
        {m.type === "income" ? "+" : m.type === "expense" ? "−" : ""}
        {money(m.amount, m.currency)}
      </span>
    </button>
  )
}

function Loading() {
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Skeleton className="h-52 rounded-2xl lg:col-span-6" />
        <Skeleton className="h-52 rounded-2xl lg:col-span-6" />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Skeleton className="h-80 rounded-2xl lg:col-span-4" />
        <Skeleton className="h-80 rounded-2xl lg:col-span-8" />
      </div>
    </div>
  )
}
