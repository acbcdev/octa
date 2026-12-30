import { useState } from "react"
import { Check, Loader2 } from "lucide-react"
import type { AssetMatch } from "@/core/store/types"
import type { Asset, AssetKind } from "@/core/types/database"
import { Button } from "@/core/ui/button"
import { Command, CommandInput, CommandItem, CommandList } from "@/core/ui/command"
import { Drialog, DrialogContent, DrialogTitle } from "@/core/ui/drialog"
import { AssetLogo, QuoteFigures } from "@/investments/asset-logo"
import { BuyForm } from "@/investments/buy-form"
import { assetSymbol } from "@/investments/import"
import { useAddAsset, useAssetSearch, useQuotes } from "@/investments/investments.api"

// Sólo acciones de EE. UU. y crypto (spec): la etiqueta evita cargar una que nunca tendrá precio.
const KINDS: Record<AssetKind, string> = { stock: "Acción EE. UU.", crypto: "Crypto" }
const CRYPTO_HINT = "Solo la moneda: BTC, no BTCUSDT."
// Escrito así parece un par, no una moneda.
const PAIR = /(USD[TC]?|BTC|ETH|BNB)$|\//

// Lo que se ve antes de escribir. Es una lista fija: no hay de dónde sacar "populares".
const POPULAR: AssetMatch[] = [
  { symbol: "AAPL", name: "Apple Inc.", kind: "stock" },
  { symbol: "NVDA", name: "NVIDIA Corporation", kind: "stock" },
  { symbol: "BTC", name: "Bitcoin", kind: "crypto" },
  { symbol: "AMZN", name: "Amazon.com, Inc.", kind: "stock" },
  { symbol: "ETH", name: "Ethereum", kind: "crypto" },
  { symbol: "MSFT", name: "Microsoft Corporation", kind: "stock" },
]

const keyOf = (a: AssetMatch) => `${a.kind}-${a.symbol}`

type Props = { assets: Asset[]; onAdded: (id: string) => void }

export function AddAsset({
  open,
  onOpenChange,
  ...search
}: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  // Acá arriba porque Esc, que es del diálogo, vuelve de la compra a la búsqueda.
  const [picked, setPicked] = useState<AssetMatch | null>(null)
  if (!open && picked) setPicked(null)

  return (
    <Drialog open={open} onOpenChange={onOpenChange}>
      <DrialogContent
        aria-describedby={undefined}
        showCloseButton={false}
        onEscapeKeyDown={(e) => {
          if (!picked) return
          e.preventDefault()
          setPicked(null)
        }}
        className="gap-0 p-0 md:max-w-xl"
      >
        <DrialogTitle className="sr-only">Agregar activo</DrialogTitle>
        {/* Alto fijo: escribir o cambiar de paso no mueve el diálogo. */}
        <div className="flex h-[min(32rem,75dvh)] flex-col">
          <Search {...search} picked={picked} onPick={setPicked} />
        </div>
      </DrialogContent>
    </Drialog>
  )
}

function Search({
  assets,
  onAdded,
  picked,
  onPick,
}: Props & { picked: AssetMatch | null; onPick: (asset: AssetMatch | null) => void }) {
  const [query, setQuery] = useState("")
  const [active, setActive] = useState("")
  const { found, stale, failed } = useAssetSearch(query)
  const add = useAddAsset()

  const typed = query.trim()
  const settled = !typed || !stale
  // Sin resultados, lo escrito se puede agregar a mano como acción o como crypto.
  const manual: AssetMatch[] =
    !typed || !settled || found.length
      ? []
      : (Object.keys(KINDS) as AssetKind[]).flatMap((kind) => {
          const symbol = assetSymbol(kind, typed)
          return symbol ? [{ symbol, name: symbol, kind }] : []
        })
  const results = typed ? [...found, ...manual] : POPULAR
  const pair = !assetSymbol("crypto", typed) && PAIR.test(typed.toUpperCase()) ? CRYPTO_HINT : null
  const problem =
    !typed || !settled || found.length
      ? null
      : (pair ??
        (manual.length === 0 ? "Símbolo no válido." : failed ? "No se pudo buscar." : null))
  const quote = useQuotes(picked ? [picked] : results)

  const existing = (a: AssetMatch) => assets.find((x) => x.kind === a.kind && x.symbol === a.symbol)
  // El id lo elige el cliente para poder abrir el Activo apenas se guarda.
  const create = (match: AssetMatch, then?: (id: string) => void) => {
    const id = crypto.randomUUID()
    add.mutate({ id, ...match }, { onSuccess: () => then?.(id) })
  }
  const follow = (match: AssetMatch, then?: (id: string) => void) => {
    if (!existing(match) && !add.isPending) create(match, then)
  }

  if (picked)
    return (
      <BuyForm
        asset={picked}
        assetId={existing(picked)?.id}
        quote={quote(picked)}
        onBack={() => onPick(null)}
        onFollow={() => follow(picked, onAdded)}
        onAdded={onAdded}
      />
    )

  return (
    <Command
      shouldFilter={false}
      label="Agregar activo"
      value={active}
      onValueChange={setActive}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return
        // Sin esto cmdk además elige la fila.
        e.preventDefault()
        const match = results.find((a) => keyOf(a) === active)
        if (match && settled) follow(match)
      }}
    >
      <CommandInput
        autoFocus
        value={query}
        onValueChange={setQuery}
        placeholder="Símbolo o empresa"
        endContent={
          !settled && <Loader2 aria-label="Buscando" className="size-4 shrink-0 animate-spin" />
        }
      />
      <CommandList className="max-h-none flex-1 pt-2">
        {!typed && <p className="px-3 py-1 text-xs text-muted-foreground">Populares</p>}
        {problem && (
          <p role="alert" className="px-3 py-2 text-sm text-destructive">
            {problem}
          </p>
        )}
        {results.map((match) => (
          <CommandItem
            key={keyOf(match)}
            value={keyOf(match)}
            // Lo de la búsqueda anterior no se elige con Enter.
            disabled={!settled}
            onSelect={() => onPick(match)}
            className="min-h-16 gap-3 px-3 [&>svg]:hidden"
          >
            <AssetLogo symbol={match.symbol} kind={match.kind} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-medium">{match.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                <span className="font-mono">{match.symbol}</span> · {KINDS[match.kind]}
              </span>
            </span>
            <QuoteFigures quote={quote(match)} />
            <span className="flex w-20 shrink-0 justify-end">
              {existing(match) ? (
                <Check aria-label="Ya está" className="mr-4 size-4 text-muted-foreground" />
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  title="Seguir (⌘↵)"
                  disabled={add.isPending}
                  // El foco se queda en el buscador.
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation()
                    follow(match)
                  }}
                >
                  {add.isPending && add.variables.symbol === match.symbol && (
                    <Loader2 className="animate-spin" />
                  )}
                  Seguir
                </Button>
              )}
            </span>
          </CommandItem>
        ))}
      </CommandList>
    </Command>
  )
}
