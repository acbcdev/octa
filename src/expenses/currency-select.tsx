import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/core/ui/select"
import { CURRENCIES, localCurrency } from "@/expenses/format"

const NAMES = new Intl.DisplayNames("es", { type: "currency" })

export function CurrencySelect({
  value,
  onChange,
}: {
  value: string
  onChange: (currency: string) => void
}) {
  // La de una notificación puede no estar en la lista.
  const options = [...new Set([localCurrency(), ...CURRENCIES, value])]
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        aria-label="Moneda"
        className="w-auto shrink-0 font-mono data-[size=default]:h-9 max-md:data-[size=default]:h-11"
      >
        {/* En el botón, sólo el código: el nombre no entra. */}
        <SelectValue>{value}</SelectValue>
      </SelectTrigger>
      <SelectContent position="popper" className="max-h-72">
        {options.map((code) => (
          <SelectItem key={code} value={code}>
            <span className="font-mono">{code}</span>
            <span className="text-muted-foreground">{NAMES.of(code)}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
