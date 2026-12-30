import { useState } from "react"
import { CalendarDays, ChevronLeft, Loader2 } from "lucide-react"
import type { AssetMatch, AssetQuote } from "@/core/store/types"
import type { Currency } from "@/core/types/database"
import { todayKey } from "@/core/lib/day"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Calendar } from "@/core/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/core/ui/select"
import { AssetLogo, QuoteFigures } from "@/investments/asset-logo"
import { money, price as priceText } from "@/investments/format"
import { CURRENCIES } from "@/investments/import"
import { useAddAsset, useSaveOperation, useTrm } from "@/investments/investments.api"

const TILE =
  "flex min-w-0 flex-col gap-1 rounded-lg bg-muted/60 px-4 py-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-within:ring-3 focus-within:ring-ring/50"
const LABEL = "text-xs text-muted-foreground"
const NUMBER = "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
const BARE = cn(
  "h-6 w-full min-w-0 bg-transparent font-mono text-sm outline-none placeholder:text-muted-foreground",
  NUMBER,
)

// El Activo y su primera compra en un paso; también se puede sólo seguir.
export function BuyForm({
  asset,
  assetId,
  quote,
  onBack,
  onFollow,
  onAdded,
}: {
  asset: AssetMatch
  // El del Activo que ya está: la compra se le suma.
  assetId: string | undefined
  quote: AssetQuote | undefined
  onBack: () => void
  onFollow: () => void
  onAdded: (id: string) => void
}) {
  const [form, setForm] = useState(() => ({
    quantity: "",
    // null = sigue la cotización hasta que se escriba un precio.
    price: null as string | null,
    currency: "USD" as Currency,
    day: todayKey(),
    fee: "",
    rate: "",
    reason: "",
  }))
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))
  const addAsset = useAddAsset()
  const save = useSaveOperation()
  const saving = addAsset.isPending || save.isPending
  // La Tasa de compra es la TRM de su día; sólo se pide si no se pudo consultar.
  const trm = useTrm(form.day, true)
  const rate = trm.isError ? form.rate : String(trm.data ?? "")
  // La cotización es de hoy y en dólares: para otro día u otra moneda se escribe.
  const quoted = quote && form.day === todayKey() && form.currency !== "COP" ? quote.price : ""
  const price = form.price ?? String(quoted)
  const total = Number(form.quantity) * Number(price) + Number(form.fee)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const id = assetId ?? crypto.randomUUID()
    try {
      // Si la Operación falla, el Activo queda y reintentar no lo duplica.
      if (!assetId) await addAsset.mutateAsync({ id, ...asset })
      await save.mutateAsync({
        id: crypto.randomUUID(),
        create: true,
        asset_id: id,
        type: "buy",
        day: form.day,
        currency: form.currency,
        quantity: Number(form.quantity),
        price: Number(price),
        amount: null,
        fee: Number(form.fee),
        rate: Number(rate),
        reason: form.reason.trim() || null,
      })
      onAdded(id)
    } catch {
      // El aviso lo da el manejador global de mutaciones; el formulario queda como estaba.
    }
  }

  return (
    <form
      aria-label="Compra"
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return
        e.preventDefault()
        onFollow()
      }}
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4"
    >
      <div className="flex items-center gap-3">
        <Button type="button" variant="ghost" size="icon" onClick={onBack} aria-label="Volver">
          <ChevronLeft />
        </Button>
        <AssetLogo symbol={asset.symbol} kind={asset.kind} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-medium">{asset.name}</p>
          <p className="font-mono text-xs text-muted-foreground">{asset.symbol}</p>
        </div>
        <QuoteFigures quote={quote} />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Figure
          label="Cantidad"
          autoFocus
          min={0.00000001}
          value={form.quantity}
          onChange={(quantity) => set({ quantity })}
        />
        <Figure
          label={`Precio ${form.currency}`}
          min={0}
          value={price}
          onChange={(typed) => set({ price: typed })}
        />
        <DateField day={form.day} onChange={(day) => set({ day })} />
        <Select
          value={form.currency}
          onValueChange={(currency) => set({ currency: currency as Currency })}
        >
          <SelectTrigger
            aria-label="Moneda"
            className={cn(
              TILE,
              "relative h-auto w-full items-start border-0 whitespace-normal data-[size=default]:h-auto dark:bg-muted/60 dark:hover:bg-muted [&>svg]:absolute [&>svg]:right-4 [&>svg]:bottom-3",
            )}
          >
            <span className={LABEL}>Moneda</span>
            <span className="flex h-6 items-center font-mono text-sm">
              <SelectValue />
            </span>
          </SelectTrigger>
          <SelectContent position="popper" className="w-(--radix-select-trigger-width)">
            {CURRENCIES.map((c) => (
              <SelectItem key={c} value={c} className="font-mono">
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className={TILE}>
          <span className={LABEL}>Comisión</span>
          <input
            type="number"
            inputMode="decimal"
            step="any"
            min={0}
            placeholder="0"
            value={form.fee}
            onChange={(e) => set({ fee: e.target.value })}
            className={BARE}
          />
        </label>
        <label className={TILE}>
          <span className={LABEL}>Razón</span>
          <input
            placeholder="¿Por qué?"
            value={form.reason}
            onChange={(e) => set({ reason: e.target.value })}
            className={cn(BARE, "font-sans")}
          />
        </label>
        {trm.isError && (
          <label className={cn(TILE, "col-span-2")}>
            <span className={LABEL}>COP por dólar</span>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min={0.00000001}
              required
              value={form.rate}
              onChange={(e) => set({ rate: e.target.value })}
              className={BARE}
            />
          </label>
        )}
      </div>

      <div className="mt-auto flex flex-col gap-2">
        <output className="block min-h-7 truncate text-right font-mono text-lg tabular-nums">
          {total > 0 &&
            (form.currency === "COP" ? money(total, "cop") : priceText(total, form.currency))}
        </output>
        <div className="flex gap-2">
          {!assetId && (
            <Button
              type="button"
              variant="secondary"
              size="lg"
              title="Seguir (⌘↵)"
              disabled={saving}
              onClick={onFollow}
              className="max-md:h-11"
            >
              Seguir
            </Button>
          )}
          <Button type="submit" size="lg" disabled={saving || !rate} className="flex-1 max-md:h-11">
            {saving && <Loader2 className="animate-spin" />}
            Agregar compra
          </Button>
        </div>
      </div>
    </form>
  )
}

// Una cifra grande con su nombre en la misma superficie.
function Figure({
  label,
  value,
  onChange,
  ...input
}: {
  label: string
  value: string
  onChange: (value: string) => void
  min: number
  autoFocus?: boolean
}) {
  return (
    <label className={cn(TILE, "cursor-text gap-2 rounded-xl p-4")}>
      <span className={LABEL}>{label}</span>
      <input
        {...input}
        type="number"
        inputMode="decimal"
        step="any"
        required
        placeholder="0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "h-12 w-full min-w-0 bg-transparent font-mono font-light outline-none placeholder:text-muted-foreground/50",
          NUMBER,
          // Una cifra larga se achica en vez de cortarse.
          value.length > 14 ? "text-lg" : value.length > 7 ? "text-2xl" : "text-4xl",
        )}
      />
    </label>
  )
}

const localDate = (day: string) => new Date(`${day}T00:00`)

function DateField({ day, onChange }: { day: string; onChange: (day: string) => void }) {
  const [open, setOpen] = useState(false)
  const date = localDate(day)
  const today = localDate(todayKey())
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger type="button" className={cn(TILE, "cursor-pointer text-left")}>
        <span className={LABEL}>Fecha</span>
        <span className="flex h-6 items-center justify-between font-mono text-sm">
          {date.toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" })}
          <CalendarDays className="size-4 text-muted-foreground" />
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) min-w-68 rounded-xl p-2"
      >
        <Calendar
          mode="single"
          required
          autoFocus
          selected={date}
          defaultMonth={date}
          captionLayout="dropdown"
          startMonth={new Date(2010, 0)}
          endMonth={today}
          disabled={{ after: today }}
          onSelect={(picked) => {
            // Las partes locales: `toISOString` correría el día según la zona.
            onChange(picked.toLocaleDateString("en-CA"))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
