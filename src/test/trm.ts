// Las dos fuentes de la TRM, que son el borde del sistema. Cada test decide la tasa de un día y qué
// fuentes están caídas.
const DEFAULTS = {
  rate: (_day: string): number | undefined => 4000,
  down: [] as ("datos.gov.co" | "vercel.app")[],
}

export const trm = { ...DEFAULTS }

export function stubTrm() {
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input)
    if (trm.down.some((host) => url.host.endsWith(host))) throw new TypeError("Failed to fetch")
    if (url.host.endsWith("datos.gov.co")) {
      const day = /vigenciadesde <= '([\d-]+)'/.exec(url.searchParams.get("$where")!)![1]
      const rate = trm.rate(day)
      return Response.json(rate ? [{ valor: String(rate) }] : [])
    }
    const day = url.searchParams.get("date")!
    const rate = trm.rate(day)
    // Sin tasa para el día responde la última que tiene.
    const from = `${rate ? day : "2000-01-01"}T05:00:00.000Z`
    return Response.json({
      data: { value: rate ?? 1, validityFrom: from, validityTo: from, success: true },
    })
  })
  beforeEach(() => void Object.assign(trm, DEFAULTS))
}
