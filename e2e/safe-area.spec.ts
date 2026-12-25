import { expect, test } from "@playwright/test"

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

test("el chat ocupa el alto entre la barra y el dock, con safe areas", async ({ page }) => {
  // En desktop los insets valen 0: sin forzarlos, este test pasaría aunque se ignoraran.
  const cdp = await page.context().newCDPSession(page)
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 59, bottom: 34 } })
  await page.addInitScript(() => localStorage.setItem("bita-storage", "local"))
  await page.goto("/chat/prueba")

  const main = page.locator("main")
  await expect(main.getByRole("button", { name: "Configurar Proveedor" })).toBeVisible()
  const layout = await main.evaluate((el) => {
    const chat = el.lastElementChild!.getBoundingClientRect()
    return { top: chat.top, bottom: chat.bottom, overflow: el.scrollHeight - el.clientHeight }
  })
  // Barra: 56 + 59. Reserva del dock: 72 + 34.
  expect(layout).toEqual({ top: 115, bottom: 844 - 106, overflow: 0 })
})
