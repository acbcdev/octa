import { afterEach, expect, test, vi } from "vitest"
import { trmOn } from "@/investments/trm"

const fetchMock = vi.fn()
vi.stubGlobal("fetch", fetchMock)
afterEach(() => fetchMock.mockReset())

test("pide la fila cuyo rango de vigencia contiene el día", async () => {
  // Respuesta real para el domingo 2025-04-20: rige la del jueves 17 al lunes 21 (Semana Santa).
  fetchMock.mockResolvedValue(Response.json([{ valor: "4306.54" }]))
  await expect(trmOn("2025-04-20")).resolves.toBe(4306.54)
  const url = new URL(fetchMock.mock.calls[0][0])
  expect(url.searchParams.get("$where")).toBe(
    "vigenciadesde <= '2025-04-20' AND vigenciahasta >= '2025-04-20'",
  )
})

test("sin fila o con error del servicio falla en vez de inventar una tasa", async () => {
  fetchMock.mockResolvedValueOnce(Response.json([]))
  await expect(trmOn("2099-01-01")).rejects.toThrow("No hay TRM")
  fetchMock.mockResolvedValueOnce(new Response("", { status: 503 }))
  await expect(trmOn("2026-01-01")).rejects.toThrow("503")
})
