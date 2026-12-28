import { useState } from "react"
import type { Asset, AssetKind } from "@/core/types/database"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogHeader, DrialogTitle } from "@/core/ui/drialog"
import { Input } from "@/core/ui/input"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import { assetSymbol } from "@/investments/import"
import { useAddAsset } from "@/investments/investments.api"

// Sólo acciones de EE. UU. y crypto (spec): la etiqueta evita cargar una que nunca tendrá precio.
const KINDS: Record<AssetKind, string> = { stock: "Acción EE. UU.", crypto: "Crypto" }
const INVALID: Record<AssetKind, string> = {
  stock: "Símbolo no válido.",
  crypto: "Solo la moneda: BTC, no BTCUSDT.",
}

type Props = { assets: Asset[]; onAdded: (id: string) => void }

export function AddAsset({
  open,
  onOpenChange,
  ...form
}: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Drialog open={open} onOpenChange={onOpenChange}>
      <DrialogContent aria-describedby={undefined} className="md:max-w-sm">
        <DrialogHeader>
          <DrialogTitle>Agregar activo</DrialogTitle>
        </DrialogHeader>
        <AssetForm {...form} />
      </DrialogContent>
    </Drialog>
  )
}

function AssetForm({ assets, onAdded }: Props) {
  const [kind, setKind] = useState<AssetKind>("stock")
  const [symbol, setSymbol] = useState("")
  const [name, setName] = useState("")
  const [invalid, setInvalid] = useState(false)
  const add = useAddAsset()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const ticker = assetSymbol(kind, symbol)
    if (!ticker) return setInvalid(true)
    const existing = assets.find((a) => a.kind === kind && a.symbol === ticker)
    if (existing) return onAdded(existing.id)
    // El id lo elige el cliente para poder abrir el Activo apenas se guarda.
    const id = crypto.randomUUID()
    add.mutate(
      { id, kind, symbol: ticker, name: name.trim() || ticker },
      { onSuccess: () => onAdded(id) },
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 max-md:px-4 max-md:pb-6">
      <ToggleGroup
        type="single"
        aria-label="Tipo"
        value={kind}
        onValueChange={(v) => {
          if (!v) return
          setKind(v as AssetKind)
          setInvalid(false)
        }}
        className="max-md:h-11"
      >
        {Object.entries(KINDS).map(([value, label]) => (
          <ToggleGroupItem key={value} value={value} className="max-md:h-9">
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Input
        autoFocus
        required
        value={symbol}
        onChange={(e) => {
          setSymbol(e.target.value)
          setInvalid(false)
        }}
        aria-invalid={invalid}
        placeholder="Símbolo"
        aria-label="Símbolo"
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        className="h-11"
      />
      {invalid && (
        <p role="alert" className="text-sm text-destructive">
          {INVALID[kind]}
        </p>
      )}
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Nombre"
        aria-label="Nombre"
        autoComplete="off"
        className="h-11"
      />
      <Button type="submit" disabled={add.isPending} className="self-start max-md:h-11">
        Agregar
      </Button>
    </form>
  )
}
