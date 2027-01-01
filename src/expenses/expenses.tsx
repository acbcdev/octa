import { useState } from "react"
import { ChevronLeft, ChevronRight, Pencil, Plus, SmartphoneNfc } from "lucide-react"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { useToday } from "@/core/lib/day"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Card } from "@/core/ui/card"
import { Skeleton } from "@/core/ui/skeleton"
import type { Account, Movement } from "@/core/types/database"
import { AccountForm } from "@/expenses/account-form"
import { useLedger } from "@/expenses/expenses.api"
import { dayText, money, monthText, shiftMonth } from "@/expenses/format"
import {
  accountOf,
  balances,
  byDay,
  matching,
  summary,
  type Balance,
  type Filter,
  type Spend,
} from "@/expenses/ledger"
import { MovementForm, TYPES } from "@/expenses/movement-form"
import { WalletConnect } from "@/expenses/wallet-connect"

const FOCUS = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
const ROW =
  "flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted active:bg-track aria-pressed:bg-muted"
const NO_CATEGORY = "Sin categoría"

type Dialog =
  | { kind: "movement"; movement: Movement | null }
  | { kind: "account"; account: Account | null }

export function Expenses() {
  const { data } = useLedger()
  const thisMonth = useToday().slice(0, 7)
  // null = el mes en curso, también cuando cambia con la app abierta.
  const [picked, setPicked] = useState<string | null>(null)
  const month = picked ?? thisMonth
  const [filter, setFilter] = useState<Filter>({})
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const close = () => setDialog(null)
  const add = () => setDialog({ kind: "movement", movement: null })

  const go = (by: number) => {
    const next = shiftMonth(month, by)
    if (next > thisMonth) return
    setPicked(next === thisMonth ? null : next)
    setFilter(({ account }) => ({ account }))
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

  return (
    <div className="fade-in mx-auto max-w-shell px-4 pt-9 pb-16 max-md:pt-3 sm:px-8">
      <header className="mb-6 flex min-h-9 items-center gap-2 max-md:mb-4 md:pr-6">
        <h1 className="mr-auto text-2xl font-semibold tracking-tight max-md:text-xl">Gastos</h1>
        {data && !empty && (
          <Button onClick={add} className="max-md:h-11">
            <Plus />
            Movimiento
          </Button>
        )}
      </header>
      {!data ? (
        <Loading />
      ) : empty ? (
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
      ) : (
        <Month
          month={month}
          last={month === thisMonth}
          accounts={accounts}
          movements={movements}
          filter={filter}
          onFilter={setFilter}
          onGo={go}
          onOpen={setDialog}
        />
      )}
      {dialog?.kind === "movement" && (
        <MovementForm
          movement={dialog.movement}
          accounts={accounts}
          movements={movements}
          accountId={filter.account}
          onClose={close}
        />
      )}
      {dialog?.kind === "account" && (
        <AccountForm account={dialog.account} accounts={accounts} onClose={close} />
      )}
    </div>
  )
}

function Month({
  month,
  last,
  accounts,
  movements,
  filter: asked,
  onFilter,
  onGo,
  onOpen,
}: {
  month: string
  last: boolean
  accounts: Account[]
  movements: Movement[]
  filter: Filter
  onFilter: (filter: Filter) => void
  onGo: (by: number) => void
  onOpen: (dialog: Dialog) => void
}) {
  // Filtrar por una Cuenta que se acaba de borrar dejaría la lista vacía sin decir por qué.
  const filter = accounts.some((a) => a.id === asked.account)
    ? asked
    : { ...asked, account: undefined }
  const ofMonth = movements.filter((m) => m.day.startsWith(month))
  const spends = summary(matching(ofMonth, accounts, { account: filter.account }))
  const days = byDay(matching(ofMonth, accounts, filter))

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 max-md:gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <Card className="gap-5 p-6 max-md:p-4">
        <div className="flex items-center gap-1">
          <h2 className="mr-auto font-medium" aria-live="polite">
            {monthText(month)}
          </h2>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Mes anterior"
            onClick={() => onGo(-1)}
            className="max-md:size-11"
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Mes siguiente"
            disabled={last}
            onClick={() => onGo(1)}
            className="max-md:size-11"
          >
            <ChevronRight />
          </Button>
        </div>
        {spends.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin movimientos</p>
        ) : (
          spends.map((spend) => (
            <SpendView
              key={spend.currency}
              spend={spend}
              picked={filter.category}
              onPick={(category) =>
                onFilter({
                  ...filter,
                  category: category === filter.category ? undefined : category,
                })
              }
            />
          ))
        )}
      </Card>
      <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-6 lg:row-span-2">
        <Accounts
          balances={balances(accounts, movements)}
          picked={filter.account}
          onPick={(id) => onFilter({ ...filter, account: id === filter.account ? undefined : id })}
          onEdit={(account) => onOpen({ kind: "account", account })}
        />
        <WalletConnect />
      </div>
      {days.length > 0 && (
        <div className="flex flex-col gap-6">
          {days.map(([day, list]) => (
            <section key={day} aria-label={dayText(day)}>
              <h3 className="mb-1 text-sm text-muted-foreground first-letter:uppercase">
                {dayText(day)}
              </h3>
              <ul className="-mx-3">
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
    </div>
  )
}

function Accounts({
  balances: rows,
  picked,
  onPick,
  onEdit,
}: {
  balances: Balance[]
  picked: string | undefined
  onPick: (id: string) => void
  onEdit: (account: Account | null) => void
}) {
  return (
    <Card className="gap-2 p-6 max-md:p-4">
      <div className="flex items-center">
        <h2 className="mr-auto font-medium">Cuentas</h2>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Nueva cuenta"
          title="Nueva cuenta"
          onClick={() => onEdit(null)}
          className="-mr-2 max-md:size-11"
        >
          <Plus />
        </Button>
      </div>
      {rows.length > 0 && (
        <ul className="-mx-3 flex flex-col">
          {rows.map(({ account, sums }) => (
            <li key={account.id} className="flex items-center">
              <button
                type="button"
                aria-pressed={picked === account.id}
                onClick={() => onPick(account.id)}
                className={cn(ROW, "flex-1 max-md:min-h-11", FOCUS)}
              >
                <span className="min-w-0 flex-1 truncate">{account.name}</span>
                <span className="flex flex-col items-end font-mono text-sm">
                  {sums.map(([currency, amount]) => (
                    <span key={currency} className="whitespace-nowrap">
                      {money(amount, currency)}
                    </span>
                  ))}
                </span>
              </button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Editar ${account.name}`}
                title="Editar"
                onClick={() => onEdit(account)}
                className="shrink-0 text-muted-foreground max-md:size-11"
              >
                <Pencil />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// Lo gastado en una moneda y en qué. Las barras son monocromas (ADR 0023) y filtran la lista.
function SpendView({
  spend: { currency, spent, income, categories },
  picked,
  onPick,
}: {
  spend: Spend
  picked: string | null | undefined
  onPick: (category: string | null) => void
}) {
  const most = categories[0]?.amount ?? 0
  return (
    <div className="@container flex flex-col gap-3">
      <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="font-mono text-[length:min(var(--text-4xl),11cqw)] leading-tight font-semibold tracking-tight whitespace-nowrap">
          <span className="sr-only">Gastado </span>
          {money(spent, currency)}
        </span>
        {income > 0 && (
          <span className="font-mono text-sm text-signal">
            <span className="sr-only">Ingresos </span>+{money(income, currency)}
          </span>
        )}
      </p>
      {categories.length > 0 && (
        <ul aria-label="Categorías" className="-mx-3">
          {categories.map(({ category, amount }) => (
            <li key={category ?? ""}>
              <button
                type="button"
                aria-pressed={picked === category}
                onClick={() => onPick(category)}
                className={cn(ROW, "flex-col items-stretch gap-1.5", FOCUS)}
              >
                <span className="flex justify-between gap-4">
                  <span className={cn("truncate", !category && "text-muted-foreground")}>
                    {category ?? NO_CATEGORY}
                  </span>
                  <span className="mono whitespace-nowrap">{money(amount, currency)}</span>
                </span>
                <span aria-hidden className="h-1.5 rounded-xs bg-track">
                  <span
                    className="block h-full min-w-1 rounded-xs bg-foreground"
                    style={{ width: `${(amount / most) * 100}%` }}
                  />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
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
    <button type="button" onClick={onOpen} className={cn(ROW, FOCUS)}>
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
          "font-mono text-sm whitespace-nowrap",
          m.type === "income" && "text-signal",
          m.type === "transfer" && "text-muted-foreground",
        )}
      >
        {m.type === "income" && "+"}
        {money(m.amount, m.currency)}
      </span>
    </button>
  )
}

function Loading() {
  return (
    <div className="grid items-start gap-8 max-md:gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <Card className="gap-5 p-6 max-md:p-4">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-10 w-56" />
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-7 w-full" />
        ))}
      </Card>
      <Card className="gap-4 p-6 max-md:p-4">
        <Skeleton className="h-5 w-20" />
        <Skeleton className="h-7 w-full" />
        <Skeleton className="h-7 w-full" />
      </Card>
    </div>
  )
}
