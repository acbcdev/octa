import { afterEach, expect, test, vi } from "vitest"
import { trmOn } from "@/investments/trm"

const fetchMock = vi.fn()
vi.stubGlobal("fetch", fetchMock)
afterEach(() => fetchMock.mockReset())

const asked = (call: number) => new URL(fetchMock.mock.calls[call][0])

// Respuesta real de la segunda fuente, con otra tasa y otra vigencia.
const second = (value: number, from: string, to: string) =>
  Response.json({
    data: {
      unit: "COP",
      validityFrom: `${from}T05:00:00.000Z`,
      validityTo: `${to}T05:00:00.000Z`,
      value,
      success: true,
    },
  })

test("pide la fila cuyo rango de vigencia contiene el día", async () => {
  // Respuesta real para el domingo 2025-04-20: rige la del jueves 17 al lunes 21 (Semana Santa).
  fetchMock.mockResolvedValue(Response.json([{ valor: "4306.54" }]))
  await expect(trmOn("2025-04-20")).resolves.toBe(4306.54)
  expect(asked(0).searchParams.get("$where")).toBe(
    "vigenciadesde <= '2025-04-20' AND vigenciahasta >= '2025-04-20'",
  )
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test.each([
  ["no hay red", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["responde con error", async () => new Response("", { status: 503 })],
  ["no tiene la fila", async () => Response.json([])],
])("si datos.gov.co falla porque %s, usa la segunda fuente", async (_, first) => {
  fetchMock.mockImplementationOnce(first)
  fetchMock.mockResolvedValueOnce(second(3386.6, "2026-12-25", "2026-12-28"))
  await expect(trmOn("2026-12-26")).resolves.toBe(3386.6)
  expect(asked(1).href).toBe("https://trm-colombia.vercel.app/?date=2026-12-26")
})

test("los dos pedidos tienen un límite de tiempo", async () => {
  const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => AbortSignal.abort())
  fetchMock.mockImplementation(async (_url, init) => {
    init?.signal?.throwIfAborted()
    return new Promise(() => {})
  })
  await expect(trmOn("2026-12-26")).rejects.toThrow("No se pudo consultar la TRM")
  expect(fetchMock).toHaveBeenCalledTimes(2)
  timeout.mockRestore()
})

test("de la segunda fuente sólo vale una tasa vigente ese día, incluidos los bordes", async () => {
  for (const [day, ok] of [
    ["2026-12-24", false],
    ["2026-12-25", true],
    ["2026-12-28", true],
    // Sin tasa publicada para el día, responde la última que tiene.
    ["2026-12-29", false],
  ] as const) {
    fetchMock.mockResolvedValueOnce(Response.json([]))
    fetchMock.mockResolvedValueOnce(second(3386.6, "2026-12-25", "2026-12-28"))
    const rate = trmOn(day)
    if (ok) await expect(rate).resolves.toBe(3386.6)
    else await expect(rate).rejects.toThrow(`No hay TRM publicada para ${day}`)
  }
})

test("con las dos caídas falla en vez de inventar una tasa", async () => {
  fetchMock.mockImplementation(async () => new Response("", { status: 503 }))
  await expect(trmOn("2026-01-01")).rejects.toThrow("No se pudo consultar la TRM de 2026-01-01")
})
