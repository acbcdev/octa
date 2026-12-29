// TRM oficial de la Superfinanciera. Las dos fuentes son públicas, sin key y con CORS abierto, y dan
// la misma tasa; la segunda sólo se usa si falla la primera (ADR 0033).

export type Trm = { day: string; rate: number } // COP por dólar vigente en `day` (YYYY-MM-DD)

// Quien la certifica, venga de la fuente que venga.
export const TRM_SOURCE = "Superfinanciera"

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(6_000) })
  if (!res.ok) throw new Error(`${new URL(url).host} respondió ${res.status}`)
  return await res.json()
}

// Cada una responde undefined si no tiene una tasa vigente ese día.
const SOURCES: ((day: string) => Promise<number | undefined>)[] = [
  // Cada fila cubre un rango: un fin de semana o festivo cae dentro de la del último día hábil.
  async (day) => {
    const query = new URLSearchParams({
      $where: `vigenciadesde <= '${day}' AND vigenciahasta >= '${day}'`,
      $limit: "1",
    })
    const [row] = await getJson<{ valor: string }[]>(
      `https://www.datos.gov.co/resource/32sa-8pi3.json?${query}`,
    )
    return row && Number(row.valor)
  },
  // Para un día sin tasa publicada responde la última que tiene: hay que mirar la vigencia. Las
  // fechas son la medianoche de Colombia en UTC, así que el día es el de la fecha UTC.
  async (day) => {
    const { data } = await getJson<{
      data: { value: number; validityFrom: string; validityTo: string }
    }>(`https://trm-colombia.vercel.app/?date=${day}`)
    const valid = data.validityFrom.slice(0, 10) <= day && day <= data.validityTo.slice(0, 10)
    return valid ? data.value : undefined
  },
]

// COP por dólar vigente en `day` (YYYY-MM-DD).
export async function trmOn(day: string): Promise<number> {
  let down = false
  for (const source of SOURCES) {
    try {
      const rate = await source(day)
      if (rate && rate > 0) return rate
    } catch {
      down = true
    }
  }
  throw new Error(
    down ? `No se pudo consultar la TRM de ${day}` : `No hay TRM publicada para ${day}`,
  )
}

export const colombiaDay = (at: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(at)

// La vigente hoy: con ella se pasa a pesos lo que se tiene.
export async function todayTrm(rateOn = trmOn): Promise<Trm> {
  const day = colombiaDay(new Date())
  return { day, rate: await rateOn(day) }
}
