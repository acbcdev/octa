import type { Company, Filed, Split } from "@/core/types/database"

// Un año fiscal con las cifras por acción en las acciones de hoy. null = sin dato.
export type Year = {
  end: string
  eps: number | null
  // Caja libre (flujo operativo − capex) por acción.
  fcf: number | null
  // Cuántas veces cubren los activos corrientes a los pasivos corrientes.
  liquidity: number | null
  // Valor en libros por acción.
  book: number | null
  netIncome: number | null
  dividend: number | null
  paysDividend: boolean
  close: number | null
}

export function annualSeries({ years }: Company, splits: Split[]): Year[] {
  // Cuántas acciones de hoy es una de `day`.
  const factor = (day: string) => splits.reduce((n, s) => (day < s.day ? n * s.ratio : n), 1)
  // Se ajusta por la fecha de presentación, no por el año fiscal: un 10-K posterior a un split ya
  // trae reexpresados los años anteriores.
  const perShare = (value: Filed | null) => value && value.val / factor(value.filed)

  return years.map((y) => {
    const shares = y.shares && y.shares.val * factor(y.shares.filed)
    return {
      end: y.end,
      eps: perShare(y.eps),
      fcf: shares && y.cfo !== null && y.capex !== null ? (y.cfo - y.capex) / shares : null,
      liquidity:
        y.assetsCurrent !== null && y.liabilitiesCurrent
          ? y.assetsCurrent / y.liabilitiesCurrent
          : null,
      book: shares && y.equity !== null ? y.equity / shares : null,
      netIncome: y.netIncome,
      dividend: perShare(y.dividend),
      paysDividend: y.paysDividend,
      // El cierre del mes ya trae los splits que rigieron dentro de ese mes.
      close: y.close && y.close.price / factor(`${y.close.month}-31`),
    }
  })
}
