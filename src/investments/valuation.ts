import type { Asset, Company, Filed, Split } from "@/core/types/database"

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

export type Verdict = "Barata" | "Justa" | "Cara"

// Una condición del Chequeo Graham (CONTEXT.md).
export type Check = {
  id: "positive" | "growth" | "liquidity" | "dividend" | "multiple"
  // null = "sin dato": no cuenta como falla.
  pass: boolean | null
  // El número detrás de la condición; null si no lo hay.
  value: number | null
  // En "positive", sobre cuántos años se contó.
  of?: number
}

// Como la nombran la pantalla y el MCP.
export const CHECK_TITLES: Record<Check["id"], string> = {
  positive: "Ganancias 10 años seguidos",
  growth: "Ganancias +33% en 10 años",
  liquidity: "Activos corrientes ≥ 2× pasivos",
  dividend: "Paga dividendos",
  multiple: "P/E × P/B ≤ 22,5",
}

export type Appraisal = {
  // null = "no calculable": por ganancias, por caja libre y el Valor razonable, que es su promedio.
  earnings: number | null
  // No está en bancos ni aseguradoras: usan solo ganancias.
  cashFlow?: number | null
  fair: number | null
  // Margen de seguridad: cuánto está el precio por encima (+) o por debajo (−) del Valor razonable,
  // y la etiqueta que le toca.
  margin: { ratio: number; verdict: Verdict } | null
  graham: Check[]
}

// Barata si el precio está 20% o más por debajo del Valor razonable; Cara si está 20% o más por encima.
function marginOf(price: number, fair: number) {
  const times = price / fair
  const verdict: Verdict = times <= 0.8 ? "Barata" : times >= 1.2 ? "Cara" : "Justa"
  return { ratio: times - 1, verdict }
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

function median(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

// Los `n` años que terminan en `years[i]`, si están todos y son seguidos.
function run(years: Year[], i: number, n: number) {
  const last = years.slice(Math.max(0, i - n + 1), i + 1)
  const oneYear = (from: Year, to: Year) => {
    const days = (Date.parse(to.end) - Date.parse(from.end)) / 86_400_000
    return days >= 340 && days <= 390
  }
  return last.length === n && last.every((y, j) => j === 0 || oneYear(last[j - 1], y)) ? last : null
}

type PerShare = (y: Year) => number | null

// Promedio de los 3 años que terminan en `years[i]`.
function average3(years: Year[], i: number, of: PerShare) {
  const values = run(years, i, 3)?.map(of)
  return values?.every((v) => v !== null) ? mean(values) : null
}

// Lo que valdría una acción según su propia historia: el promedio de 3 años por acción, por el
// múltiplo mediano que el mercado pagó sobre esa misma base.
function byMethod(years: Year[], of: PerShare) {
  if (years.filter((y) => of(y) !== null).length < 5) return null
  const current = average3(years, years.length - 1, of)
  if (current === null || current <= 0) return null
  const multiples = years.flatMap(({ close }, i) => {
    const base = average3(years, i, of)
    return close !== null && base !== null && base > 0 ? [close / base] : []
  })
  return multiples.length > 0 ? current * median(multiples) : null
}

// Bancos y aseguradoras, por su código de industria: su caja libre no dice nada.
function financial(sic: string | null) {
  const code = Number(sic)
  return (code >= 6020 && code <= 6199) || code === 6211 || (code >= 6300 && code <= 6399)
}

function graham(years: Year[], price: number): Check[] {
  const i = years.length - 1
  const latest = years[i]
  const decade = run(years, i, 10)
  const check = (id: Check["id"], pass: boolean | null, value: number | null = null): Check => ({
    id,
    pass,
    value,
  })

  // Un año en pérdidas basta para fallar; para cumplir tienen que estar los 10.
  const recent = years.slice(-10)
  const lost = recent.some((y) => y.netIncome !== null && y.netIncome <= 0)
  const gained = recent.filter((y) => (y.netIncome ?? 0) > 0).length
  const positive: Check =
    lost || decade?.every((y) => y.netIncome !== null)
      ? { ...check("positive", !lost, gained), of: recent.length }
      : check("positive", null)

  // Los mismos promedios de 3 años que el Valor razonable: el último contra el de los años 10, 9 y 8
  // hacia atrás.
  const eps: PerShare = (y) => y.eps
  const before = decade && average3(years, i - 7, eps)
  const now = average3(years, i, eps)
  const growth =
    before === null || now === null
      ? check("growth", null)
      : before <= 0
        ? check("growth", false)
        : check("growth", now * 3 >= before * 4, now / before - 1)

  const { liquidity, dividend, paysDividend, book } = latest
  // Con pérdidas o patrimonio negativo falla: dos negativos darían un producto que pasa.
  const product =
    now !== null && book !== null && now > 0 && book > 0 ? (price / now) * (price / book) : null
  const multiple =
    now === null || book === null
      ? check("multiple", null)
      : check("multiple", product !== null && product <= 22.5, product)

  return [
    positive,
    growth,
    check("liquidity", liquidity === null ? null : liquidity >= 2, liquidity),
    check("dividend", paysDividend, paysDividend && dividend !== null ? dividend / price : null),
    multiple,
  ]
}

// null = no hay datos de la empresa: sin 10-K, sin resultados todavía, o sin precio (los splits
// llegan con él, y sin ellos las cifras por acción podrían estar mal).
export function appraise({
  price,
  splits,
  company,
}: Pick<Asset, "price" | "splits" | "company">): Appraisal | null {
  if (price === null || !company?.years.length) return null
  const years = annualSeries(company, splits)
  const value = (fair: number | null) => ({
    fair,
    margin: fair === null ? null : marginOf(price, fair),
  })

  const checks = graham(years, price)
  const earnings = byMethod(years, (y) => y.eps)
  if (financial(company.sic)) return { earnings, ...value(earnings), graham: checks }
  const cashFlow = byMethod(years, (y) => y.fcf)
  const both = earnings !== null && cashFlow !== null
  return { earnings, cashFlow, ...value(both ? (earnings + cashFlow) / 2 : null), graham: checks }
}
