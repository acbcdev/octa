import { expect, test } from "@playwright/test"

test("el reloj termina el cronómetro sin esperar", async ({ page }) => {
  await page.goto("/?test=cronometro&seed=1")
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByText("24:00").first()).toBeVisible()
  await page.evaluate(() => void globalThis.octa!.clock.advance("1m"))
  await expect(page.getByText("Enfoque — 25 min listos")).toBeVisible()
  const today = await page.evaluate(async () =>
    (await globalThis.octa!.state()).habitLog.find(
      (r) => r.habit_id === "h-enfoque" && r.day === "2026-03-02",
    ),
  )
  expect(today?.amount).toBe(25 * 60)
})

test("recargar conserva la sesión y los datos del navegador quedan intactos", async ({ page }) => {
  await page.goto("/")
  await page.evaluate(() => localStorage.setItem("bita-local:notes", "[]"))
  await page.goto("/note/nota-suelta?test=demo")
  const title = page.getByRole("textbox", { name: "Título" })
  await expect(title).toHaveText("Nota suelta")
  await page.evaluate(() => void globalThis.octa!.clock.advance("2d"))
  await page.reload()
  await expect(title).toHaveText("Nota suelta")
  expect(await page.evaluate(() => new Date().getDate())).toBe(4)

  await page.goto("/?test=off")
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole("main")).toBeVisible()
  expect(
    await page.evaluate(() => [localStorage.getItem("bita-local:notes"), typeof globalThis.octa]),
  ).toEqual(["[]", "undefined"])
})

test("los enlaces abren Inversiones, un overlay o el login", async ({ page }) => {
  const outside: string[] = []
  page.on("response", (r) => {
    if (new URL(r.url()).hostname !== "localhost" && r.url().startsWith("http"))
      outside.push(r.url())
  })
  await page.goto("/investments/a-aapl?test=demo")
  await expect(page.getByRole("heading", { name: "Apple" })).toBeVisible()
  await page.goto("/investments/mercado?test=demo")
  await expect(page.getByText("S&P 500").first()).toBeVisible()
  await page.goto("/chat/chat-1?test=demo")
  await expect(page.getByText("Te faltan dos notas").first()).toBeVisible()
  await page.goto("/?test=demo&open=settings")
  await expect(page.getByRole("dialog", { name: "Ajustes" })).toBeVisible()
  await page.goto("/login?test=sin-sesion")
  await expect(page.getByRole("textbox").first()).toBeVisible()
  await page.goto("/?test=nada")
  await expect(page.getByText('No existe el escenario "nada"')).toBeVisible()
  expect(outside).toEqual([])
})

test("simular días en el enlace llega al mismo estado las dos veces", async ({ page }) => {
  const open = async () => {
    await page.goto("/?test=demo&seed=7&days=20")
    await expect(page.getByRole("main")).toBeVisible()
    return page.evaluate(async () => {
      const { simulation, clock, state } = globalThis.octa!
      return JSON.stringify([simulation, clock.now(), await state()])
    })
  }
  expect(await open()).toBe(await open())
})
