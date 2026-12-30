import { useState } from "react"
import type { AssetQuote } from "@/core/store/types"
import type { AssetKind } from "@/core/types/database"
import { cn } from "@/core/lib/utils"
import { price, tone } from "@/investments/format"

// Logo de Parqet; sin él, la inicial. La caja es fija: una imagen tardía no mueve nada.
export function AssetLogo({
  symbol,
  kind,
  className,
}: {
  symbol: string
  kind: AssetKind
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  const path = kind === "crypto" ? "crypto" : "symbol"
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-sm font-medium text-muted-foreground",
        className,
      )}
    >
      {failed ? (
        symbol[0]
      ) : (
        <img
          src={`https://assets.parqet.com/logos/${path}/${symbol}?format=png&size=64`}
          alt=""
          className="size-full object-contain"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  )
}

// El ancho se reserva aunque el precio no haya llegado.
export function QuoteFigures({ quote }: { quote: AssetQuote | undefined }) {
  return (
    <span className="mono flex w-28 shrink-0 flex-col items-end">
      {quote && (
        <>
          {price(quote.price, "USD")}
          <span className={cn("text-xs", tone(quote.change))}>
            {quote.change > 0 ? "+" : ""}
            {quote.change.toLocaleString("es-CO", { maximumFractionDigits: 2 })}%
          </span>
        </>
      )}
    </span>
  )
}
