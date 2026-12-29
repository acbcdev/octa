import { useId } from "react"
import { cn } from "@/core/lib/utils"
import type { Asset } from "@/core/types/database"
import {
  heldText,
  money,
  rate,
  shortDay,
  signed,
  timeText,
  tone,
  type Cur,
} from "@/investments/format"
import { Excluded } from "@/investments/overview"
import type { Portfolio } from "@/investments/portfolio"
import type { Money, Statement } from "@/investments/position"
import { colombiaDay, TRM_SOURCE, type Trm } from "@/investments/trm"
import { Valuation } from "@/investments/valuation-view"

// Las cuentas de un Activo, o de todo el portafolio cuando no se pasa ninguno.
export function Detail({
  portfolio,
  trm,
  asset,
}: {
  portfolio: Portfolio
  trm: Trm | null
  asset?: Asset
}) {
  const headingId = useId()
  const position = portfolio.holdings.find((h) => h.asset.id === asset?.id)?.position
  const own = position && !position.incomplete ? position : null
  const figures = asset ? own : portfolio.holdings.length > 0 ? portfolio.total : null
  const held = own && heldText(own)
  const open = asset ? !!held : portfolio.total.open

  return (
    <section aria-labelledby={headingId}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id={headingId} className="truncate text-lg font-semibold tracking-tight">
          {asset?.name ?? "Todo"}
        </h2>
        {!asset && <Excluded names={portfolio.excluded} />}
        {/* La hora se ve una sola vez, en la cabecera: la de cada dato queda al pasar el mouse. */}
        {asset?.price != null && asset.price_at && (
          <p
            className="ml-auto font-mono text-sm"
            title={`${asset.price_source} · ${timeText(asset.price_at)}`}
          >
            {money(asset.price, "usd")}
          </p>
        )}
      </div>
      {held && <p className="mono-dim mt-1">{held}</p>}
      {position?.incomplete && (
        <p role="alert" className="mt-4 text-sm">
          <span className="text-destructive">Historial incompleto.</span> Falta una compra.
        </p>
      )}
      {/* Con cifras muy largas en una columna angosta, la tabla se desplaza en vez de recortarse. */}
      {figures && (
        <div className="overflow-x-auto">
          <Figures figures={figures} open={open} />
        </div>
      )}
      {/* Con la que se pasó a pesos lo que se tiene, y de qué día es si no es la de hoy. */}
      {figures && open && trm && (
        <p className="mono-dim mt-3" title={TRM_SOURCE}>
          TRM ${rate(trm.rate)}
          {trm.day !== colombiaDay(new Date()) && ` del ${shortDay(`${trm.day}T12:00`)}`}
        </p>
      )}
      {/* Una crypto no tiene resultados que valorar. */}
      {asset?.kind === "stock" && (
        <div className="mt-8">
          <Valuation asset={asset} />
        </div>
      )}
    </section>
  )
}

const has = (gain: Money) => Math.abs(gain.usd) > 1e-8 || Math.abs(gain.cop) > 1e-8

function Figures({ figures, open }: { figures: Statement; open: boolean }) {
  const { total } = figures
  return (
    <table className="mt-6 w-full border-collapse text-sm">
      <thead>
        <tr className="text-xs text-muted-foreground">
          <td />
          <th className="pb-2 text-right font-normal">USD</th>
          <th className="pb-2 text-right font-normal">COP</th>
        </tr>
      </thead>
      <tbody>
        {/* Sin nada en la mano, costo y valor son cero por definición: no se muestran. */}
        {open && (
          <>
            <Line title="Costo" of={figures.cost} />
            <Line title="Valor" of={figures.value} />
            <Line title="Sin vender" of={figures.unrealized} plus top />
          </>
        )}
        {has(figures.realized) && <Line title="Vendido" of={figures.realized} plus />}
        {has(figures.dividends) && <Line title="Dividendos" of={figures.dividends} plus />}
        <Line title="Ganancia" of={total} plus strong top />
        {total && (
          <>
            <Line title="Del activo" of={{ cop: total.asset }} plus sub />
            <Line title="Del dólar" of={{ cop: total.dollar }} plus sub />
          </>
        )}
      </tbody>
    </table>
  )
}

function Line({
  title,
  of,
  plus,
  strong,
  sub,
  top,
}: {
  title: string
  // null = todavía no se sabe: la celda queda vacía, nunca en cero.
  of: Partial<Record<Cur, number>> | null
  plus?: boolean
  strong?: boolean
  sub?: boolean
  top?: boolean
}) {
  const cell = (cur: Cur) => {
    const n = of?.[cur]
    return (
      <td
        className={cn(
          "pl-3 text-right font-mono text-xs whitespace-nowrap",
          strong && n !== undefined && tone(n),
        )}
      >
        {n !== undefined && (plus ? signed(n, cur) : money(n, cur))}
      </td>
    )
  }
  return (
    <tr
      className={cn(
        "h-8",
        top && "border-t",
        strong && "font-semibold",
        sub && "text-muted-foreground",
      )}
    >
      <th
        scope="row"
        className={cn(
          "text-left font-normal whitespace-nowrap",
          strong && "font-semibold",
          sub && "pl-4",
        )}
      >
        {title}
      </th>
      {cell("usd")}
      {cell("cop")}
    </tr>
  )
}
