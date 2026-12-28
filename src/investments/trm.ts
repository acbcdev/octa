// TRM oficial (Superfinanciera vía datos.gov.co): pública, sin key y con CORS abierto.
const TRM_URL = "https://www.datos.gov.co/resource/32sa-8pi3.json"

// COP por dólar vigente en `day` (YYYY-MM-DD). Cada fila cubre un rango, así que un fin de semana o
// festivo cae dentro de la del último día hábil.
export async function trmOn(day: string): Promise<number> {
  const query = new URLSearchParams({
    $where: `vigenciadesde <= '${day}' AND vigenciahasta >= '${day}'`,
    $limit: "1",
  })
  const res = await fetch(`${TRM_URL}?${query}`)
  if (!res.ok) throw new Error(`No se pudo consultar la TRM (${res.status})`)
  const [row] = (await res.json()) as { valor: string }[]
  const rate = Number(row?.valor)
  if (!(rate > 0)) throw new Error(`No hay TRM publicada para ${day}`)
  return rate
}
