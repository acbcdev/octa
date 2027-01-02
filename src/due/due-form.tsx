import { useLayoutEffect, useRef, useState, type FormEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Bell, CalendarDays, ChevronLeft, RotateCw, Trash2 } from "lucide-react"
import { shortDay, todayKey } from "@/core/lib/day"
import { SNAPSHOT_KEY } from "@/core/lib/snapshot"
import { cn } from "@/core/lib/utils"
import {
  requestReminderPermission,
  syncDueReminders,
} from "@/core/native/notifications/reminder-scheduler"
import type { Snapshot } from "@/core/store/types"
import type { DueCycle, DueItem } from "@/core/types/database"
import { Button } from "@/core/ui/button"
import { Calendar } from "@/core/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/core/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import {
  activeMonthsInYear,
  amountText,
  CYCLES,
  daysUntil,
  DUE_CURRENCIES,
  monthlyEquivalent,
  nextDay,
  whenText,
} from "@/due/due"
import { useSaveDue } from "@/due/due.api"
import { amountText as formatPlainAmount, parseAmount } from "@/expenses/format"
import { primaryCurrency } from "@/investments/format"

const KINDS = { subscription: "Suscripción", date: "Fecha" } as const
type Kind = keyof typeof KINDS

const NO_REMINDER = "none"
const REMINDERS: [string, string][] = [
  [NO_REMINDER, "Sin aviso"],
  ["0", "El mismo día"],
  ["1", "1 día antes"],
  ["3", "3 días antes"],
  ["7", "7 días antes"],
  ["15", "15 días antes"],
  ["30", "30 días antes"],
  ["60", "60 días antes"],
]
// Renovar un documento lleva semanas; cancelar una suscripción, un rato.
const DEFAULT_REMINDER: Record<Kind, string> = { subscription: "3", date: "30" }

const MONTH_LETTERS = ["E", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"]
const CURRENCY_SYMBOL: Record<string, string> = {
  USD: "$",
  COP: "$",
  MXN: "$",
  ARS: "$",
  CLP: "$",
  EUR: "€",
  GBP: "£",
  BRL: "R$",
  PEN: "S/",
}

const TILE =
  "flex flex-col gap-1 rounded-lg border-0 bg-secondary px-3.5 py-2.5 transition-colors hover:bg-track focus-within:bg-track focus-within:ring-3 focus-within:ring-ring/50"
const TILE_LABEL = "text-xs font-medium text-muted-foreground"
const TILE_SELECT =
  "h-7 w-full justify-between border-0 bg-transparent dark:bg-transparent px-0 py-0 text-base font-medium text-foreground shadow-none hover:bg-transparent dark:hover:bg-transparent focus-visible:ring-0"

const localDate = (day: string) => new Date(`${day}T00:00`)

function addYears(day: string, years: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day
  const [y, m, d] = day.split("-").map(Number)
  return `${y + years}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
}

type FormState = {
  kind: Kind
  name: string
  amount: string
  currency: string
  cycle: DueCycle
  day: string
  remind: string | null
}

function initialForm(
  item: DueItem | undefined,
  shownDay: string,
  fallbackCurrency: string,
): FormState {
  return {
    kind: (item && !item.cycle ? "date" : "subscription") as Kind,
    name: item?.name ?? "",
    amount: item?.amount != null ? formatPlainAmount(item.amount) : "",
    currency: item?.currency ?? fallbackCurrency,
    cycle: item?.cycle ?? ("month" as DueCycle),
    day: shownDay,
    // null = el de su tipo, hasta que se elija uno.
    remind: item ? String(item.remind_days ?? NO_REMINDER) : null,
  }
}

function summaryLine(form: FormState, remind: string): string {
  const isSub = form.kind === "subscription"
  const parts: string[] = []
  const amt = parseAmount(form.amount)
  if (isSub && amt !== null && amt > 0) {
    parts.push(amountText(amt, form.currency))
    parts.push(CYCLES[form.cycle])
  } else if (!isSub) {
    parts.push("Fecha")
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(form.day)) {
    parts.push(shortDay(`${form.day}T12:00`))
  }
  if (remind !== NO_REMINDER) {
    const label = REMINDERS.find(([v]) => v === remind)?.[1]
    if (label) parts.push(label.toLowerCase())
  }
  return parts.join(" · ")
}

export function DueForm({
  item,
  lastCurrency,
  onBack,
  onCancelNew,
  onSaved,
  onDelete,
}: {
  item?: DueItem
  lastCurrency?: string
  onBack?: () => void
  onCancelNew?: () => void
  onSaved?: (id: string, created: boolean) => void
  onDelete?: (item: DueItem) => void
}) {
  const today = todayKey()
  const fallbackCurrency = lastCurrency ?? primaryCurrency().toUpperCase()
  // Lo que se muestra es el próximo cobro, no el día guardado.
  const [shownDay] = useState(() => (item ? nextDay(item, today) : ""))
  const [base] = useState(() => initialForm(item, shownDay, fallbackCurrency))
  const [form, setForm] = useState(base)
  const [error, setError] = useState<{ field: "name" | "amount" | "day"; message: string } | null>(
    null,
  )
  const qc = useQueryClient()
  const save = useSaveDue()

  const subscription = form.kind === "subscription"
  const remind = form.remind ?? DEFAULT_REMINDER[form.kind]
  const parsedAmount = parseAmount(form.amount)
  const validAmount = parsedAmount !== null && parsedAmount > 0
  const days = form.day && /^\d{4}-\d{2}-\d{2}$/.test(form.day) ? daysUntil(form.day, today) : null
  const isOverdue = !subscription && days !== null && days < 0
  const perMonth = subscription && validAmount ? monthlyEquivalent(parsedAmount, form.cycle) : null
  const perYear = perMonth !== null ? perMonth * 12 : null
  const year = Number(today.slice(0, 4))
  const hitMonths = subscription && form.day ? activeMonthsInYear(form.day, form.cycle, year) : null
  const symbol = CURRENCY_SYMBOL[form.currency] ?? form.currency

  const dirty = item
    ? form.kind !== base.kind ||
      form.name !== base.name ||
      form.day !== base.day ||
      remind !== (base.remind ?? DEFAULT_REMINDER[base.kind]) ||
      (subscription &&
        (parsedAmount !== parseAmount(base.amount) ||
          form.currency !== base.currency ||
          form.cycle !== base.cycle))
    : form.name.trim() !== ""

  function patch(next: Partial<FormState>) {
    setForm((prev) => ({ ...prev, ...next }))
    setError(null)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const name = form.name.trim()
    if (!name) {
      setError({ field: "name", message: "Escribe un nombre" })
      return
    }
    if (subscription && !validAmount) {
      setError({ field: "amount", message: "Ingresa un monto mayor a 0" })
      return
    }
    if (!form.day) {
      setError({ field: "day", message: "Elige una fecha" })
      return
    }
    const id = item?.id ?? crypto.randomUUID()
    const cycle = subscription ? form.cycle : null
    save.mutate({
      id,
      create: !item,
      name,
      // Sin tocar la fecha ni la frecuencia se conserva la original: un cobro del 31 que hoy cae el 28 sigue siendo del 31.
      day: item && form.day === shownDay && cycle === item.cycle ? item.day : form.day,
      cycle,
      amount: subscription ? parsedAmount : null,
      currency: subscription ? form.currency : null,
      remind_days: remind === NO_REMINDER ? null : Number(remind),
    })
    if (remind !== NO_REMINDER) {
      // Al guardar todavía podía faltar el permiso: con él recién dado, se programa ahora.
      void requestReminderPermission().then((permission) => {
        if (permission === "granted") void syncDueReminders(qc.getQueryData<Snapshot>(SNAPSHOT_KEY))
      })
    }
    onSaved?.(id, !item)
  }

  const primaryDerived =
    form.cycle === "month"
      ? { suffix: "/ año", value: perYear !== null ? amountText(perYear, form.currency) : "—" }
      : { suffix: "/ mes", value: perMonth !== null ? amountText(perMonth, form.currency) : "—" }

  const secondaryDerived =
    form.cycle !== "month" && form.cycle !== "year" && perYear !== null
      ? `${amountText(perYear, form.currency)} / año`
      : days !== null
        ? whenText(days, form.cycle)
        : null

  return (
    <form onSubmit={submit} noValidate className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 pt-4 pb-5 md:px-8 md:pt-7">
        {onBack && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2 md:hidden"
            onClick={onBack}
          >
            <ChevronLeft />
            Suscripciones
          </Button>
        )}

        {/* Header: título editable directo + Trash2 */}
        <div className="flex items-center gap-2">
          <input
            aria-label="Nombre"
            autoFocus={!item}
            autoComplete="off"
            aria-invalid={error?.field === "name"}
            placeholder={
              subscription ? "Netflix, gimnasio, arriendo" : "Pasaporte, seguro, garantía"
            }
            value={form.name}
            onChange={(e) => patch({ name: e.target.value })}
            className={cn(
              "h-auto w-full min-w-0 flex-1 truncate border-0 bg-transparent px-0 text-2xl font-semibold tracking-tight outline-none placeholder:text-muted-foreground/50",
              error?.field === "name" && "text-destructive placeholder:text-destructive/60",
            )}
          />
          {item && onDelete && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Borrar ${item.name}`}
              title="Borrar"
              onClick={() => onDelete(item)}
              className="shrink-0 text-muted-foreground hover:text-destructive max-md:size-11"
            >
              <Trash2 />
            </Button>
          )}
        </div>

        {error?.field === "name" && (
          <p role="alert" className="-mt-4 text-xs text-destructive">
            {error.message}
          </p>
        )}

        {/* Bloque derivado + barra de 12 meses: solo al editar, nunca en `new` */}
        {item && (
          <div className="flex flex-col gap-3">
            {subscription ? (
              <>
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 font-mono tabular-nums">
                  <span className="text-stat">{primaryDerived.value}</span>
                  <span className="text-sm text-muted-foreground">{primaryDerived.suffix}</span>
                  {secondaryDerived && (
                    <span
                      className={cn(
                        "ml-auto text-sm",
                        days !== null && days <= 7 ? "text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {secondaryDerived}
                    </span>
                  )}
                </div>

                {hitMonths && (
                  <div className="grid grid-cols-12 gap-1.5" aria-label="Meses de cobro en el año">
                    {MONTH_LETTERS.map((letter, idx) => {
                      const hit = hitMonths.has(idx)
                      return (
                        <div key={idx} className="flex flex-col items-center gap-1">
                          <span
                            className={cn(
                              "h-1.5 w-full rounded-xs transition-colors",
                              hit ? "bg-foreground/80" : "bg-track",
                            )}
                          />
                          <span
                            className={cn(
                              "font-mono text-2xs",
                              hit ? "text-muted-foreground" : "text-muted-foreground/40",
                            )}
                          >
                            {letter}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </>
            ) : (
              <div className="flex items-baseline gap-3">
                <span
                  className={cn(
                    "font-mono text-stat tabular-nums",
                    isOverdue
                      ? "text-destructive"
                      : days !== null && days <= 7
                        ? "text-foreground"
                        : "text-fg-secondary",
                  )}
                >
                  {days !== null ? whenText(days, null) : "—"}
                </span>
                {isOverdue && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => patch({ day: addYears(form.day, 1) })}
                    className="ml-auto"
                  >
                    <RotateCw />
                    Renovar +1 año
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Tipo */}
        <ToggleGroup
          type="single"
          aria-label="Tipo"
          value={form.kind}
          onValueChange={(v) => v && patch({ kind: v as Kind })}
          className="max-md:h-11"
        >
          {Object.entries(KINDS).map(([value, label]) => (
            <ToggleGroupItem key={value} value={value} className="max-md:h-9">
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        {/* Tiles estructurados sin borde */}
        <div className="flex flex-col gap-3">
          {subscription && (
            <div className="grid grid-cols-[1.45fr_1fr] gap-3 max-sm:grid-cols-1">
              <div>
                <div
                  className={cn(TILE, error?.field === "amount" && "ring-2 ring-destructive/50")}
                >
                  <label htmlFor="due-amount" className={TILE_LABEL}>
                    Monto
                  </label>
                  <div className="flex items-center gap-2">
                    <CurrencyInput
                      id="due-amount"
                      symbol={symbol}
                      value={form.amount}
                      invalid={error?.field === "amount"}
                      onChange={(amount) => patch({ amount })}
                    />
                    <Select value={form.currency} onValueChange={(currency) => patch({ currency })}>
                      <SelectTrigger
                        aria-label="Moneda"
                        className="h-7 w-fit shrink-0 gap-1 rounded-pill border-0 bg-transparent px-2 font-mono text-xs text-muted-foreground shadow-none hover:bg-foreground/6 hover:text-foreground dark:bg-transparent dark:hover:bg-foreground/6"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent position="popper" align="end">
                        {DUE_CURRENCIES.map((c) => (
                          <SelectItem key={c} value={c} className="font-mono text-xs">
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {error?.field === "amount" && (
                  <p role="alert" className="mt-1.5 text-xs text-destructive">
                    {error.message}
                  </p>
                )}
              </div>

              <div className={TILE}>
                <span className={TILE_LABEL}>Frecuencia</span>
                <Select
                  value={form.cycle}
                  onValueChange={(cycle) => patch({ cycle: cycle as DueCycle })}
                >
                  <SelectTrigger aria-label="Frecuencia" className={TILE_SELECT}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper" align="end">
                    {Object.entries(CYCLES).map(([v, text]) => (
                      <SelectItem key={v} value={v}>
                        {text}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
            <div>
              <DateTile
                label={subscription ? "Próximo cobro" : "Vence"}
                day={form.day}
                today={today}
                invalid={error?.field === "day"}
                onChange={(day) => patch({ day })}
              />
              {error?.field === "day" && (
                <p role="alert" className="mt-1.5 text-xs text-destructive">
                  {error.message}
                </p>
              )}
            </div>

            <div className={TILE}>
              <span className={cn(TILE_LABEL, "flex items-center gap-1.5")}>
                <Bell className="size-3" aria-hidden />
                Aviso en el celular
              </span>
              <Select value={remind} onValueChange={(next) => patch({ remind: next })}>
                <SelectTrigger aria-label="Aviso en el celular" className={TILE_SELECT}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="end">
                  {REMINDERS.map(([v, text]) => (
                    <SelectItem key={v} value={v}>
                      {text}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </div>

      {/* Footer fijo estilo HabitForm */}
      <div className="flex items-center justify-end gap-2 border-t px-5 py-3 max-md:grid max-md:grid-cols-2">
        <span className="mono-dim mr-auto truncate text-xs max-md:col-span-2">
          {summaryLine(form, remind)}
        </span>
        <Button
          type="button"
          variant="ghost"
          block
          disabled={!!item && !dirty}
          onClick={() => (item ? setForm(base) : onCancelNew?.())}
        >
          Cancelar
        </Button>
        <Button type="submit" block disabled={!dirty && !error}>
          {item ? "Guardar" : "Crear"}
        </Button>
      </div>
    </form>
  )
}

function formatLiveCurrency(raw: string, prev: string): string {
  const normalized =
    !prev.includes(",") && raw.endsWith(".") && raw.length === prev.length + 1
      ? `${raw.slice(0, -1)},`
      : raw
  const commaIdx = normalized.indexOf(",")
  const hasComma = commaIdx !== -1
  const intPart = (hasComma ? normalized.slice(0, commaIdx) : normalized).replace(/\D/g, "")
  const fracPart = hasComma
    ? normalized
        .slice(commaIdx + 1)
        .replace(/\D/g, "")
        .slice(0, 2)
    : ""

  if (!intPart && !hasComma) return ""
  const cleanInt = intPart.replace(/^0+(?=\d)/, "")
  const formattedInt = (cleanInt || (hasComma ? "0" : "")).replace(/\B(?=(\d{3})+(?!\d))/g, ".")
  return hasComma ? `${formattedInt},${fracPart}` : formattedInt
}

function CurrencyInput({
  id,
  symbol,
  value,
  invalid,
  onChange,
}: {
  id: string
  symbol: string
  value: string
  invalid?: boolean
  onChange: (value: string) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const caretSigRef = useRef<number | null>(null)

  const parsed = parseAmount(value)
  const display =
    value === ""
      ? ""
      : value.endsWith(",") || /,\d*0$/.test(value)
        ? value
        : parsed !== null
          ? formatPlainAmount(parsed)
          : value

  useLayoutEffect(() => {
    const sig = caretSigRef.current
    const el = inputRef.current
    if (sig === null || !el) return
    caretSigRef.current = null
    let seen = 0
    let pos = display.length
    for (let i = 0; i < display.length; i++) {
      if (seen === sig) {
        pos = i
        break
      }
      if (/[\d,]/.test(display[i])) seen++
    }
    el.setSelectionRange(pos, pos)
  }, [display])

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value
    const sel = e.target.selectionStart ?? raw.length
    const normalizedForCaret =
      !display.includes(",") && raw.endsWith(".") && raw.length === display.length + 1
        ? `${raw.slice(0, -1)},`
        : raw
    caretSigRef.current = (normalizedForCaret.slice(0, sel).match(/[\d,]/g) ?? []).length
    onChange(formatLiveCurrency(raw, display))
  }

  return (
    <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
      <span className="shrink-0 font-mono text-base text-muted-foreground select-none">
        {symbol}
      </span>
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        aria-invalid={invalid}
        value={display}
        onChange={handleChange}
        className={cn(
          "h-7 w-0 min-w-0 flex-1 bg-transparent font-mono text-lg font-medium tracking-tight tabular-nums outline-none placeholder:text-muted-foreground/45",
          invalid && "text-destructive",
        )}
      />
    </span>
  )
}

function DateTile({
  label,
  day,
  today,
  invalid,
  onChange,
}: {
  label: string
  day: string
  today: string
  invalid?: boolean
  onChange: (day: string) => void
}) {
  const [open, setOpen] = useState(false)
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(day)
  const date = valid ? localDate(day) : undefined
  const defaultMonth = date ?? localDate(today)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        aria-label={label}
        aria-invalid={invalid}
        className={cn(
          TILE,
          "w-full cursor-pointer text-left outline-none",
          invalid && "ring-2 ring-destructive/50",
        )}
      >
        <span className={TILE_LABEL}>{label}</span>
        <span className="flex h-7 items-center justify-between gap-2 font-mono text-sm tabular-nums">
          <span className={cn(!valid && "text-muted-foreground")}>
            {date
              ? date.toLocaleDateString("es-CO", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })
              : "Elegir fecha"}
          </span>
          <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 rounded-xl p-2">
        <Calendar
          mode="single"
          autoFocus
          selected={date}
          defaultMonth={defaultMonth}
          captionLayout="dropdown"
          startMonth={new Date(2020, 0)}
          endMonth={new Date(2040, 11)}
          onSelect={(picked) => {
            if (!picked) return
            onChange(picked.toLocaleDateString("en-CA"))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
