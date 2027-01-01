import type { ReactElement } from "react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import { useCurrency } from "@/investments/currency"
import { money, percent, share, signed } from "@/investments/format"
import type { Row } from "@/investments/today"

// El detalle de un Activo al pasar por encima.
export function TodayTip({ row, children }: { row: Row; children: ReactElement }) {
  const [first] = useCurrency()
  return (
    <Tooltip disableHoverableContent>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent className="pointer-events-none">
        <span className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1">
          <span className="col-span-2 font-medium">{row.asset.name}</span>
          <span>Valor</span>
          <span className="text-right font-mono">{money(row.value, first)}</span>
          <span>Ganancia</span>
          <span className="text-right font-mono">{signed(row.gain, first)}</span>
          {row.pct !== null && (
            <>
              <span>Rendimiento</span>
              <span className="text-right font-mono">{percent(row.pct, 100)}</span>
            </>
          )}
          <span>Peso</span>
          <span className="text-right font-mono">{share(row.weight, 100)}</span>
        </span>
      </TooltipContent>
    </Tooltip>
  )
}
