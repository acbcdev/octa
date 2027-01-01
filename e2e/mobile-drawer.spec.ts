import { expect, test, type Page } from "@playwright/test"

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

async function openReviewNote(page: Page, paragraphs = 1) {
  await page.addInitScript((length) => {
    localStorage.setItem("bita-storage", "local")
    localStorage.setItem(
      "bita-local:notebooks",
      JSON.stringify([{ id: "cuaderno", name: "Cuaderno", status: "active" }]),
    )
    localStorage.setItem(
      "bita-local:notes",
      JSON.stringify([
        {
          id: "nota-movil",
          notebook_id: "cuaderno",
          title: "Nota móvil",
          kind: "note",
          position: 0,
          content: {
            type: "doc",
            content: Array.from({ length }, (_, i) => ({
              type: "paragraph",
              content: [{ type: "text", text: `Párrafo ${i + 1}` }],
            })),
          },
        },
      ]),
    )
  }, paragraphs)
  await page.goto("/")
  await page.getByRole("button", { name: "Abrir Nota móvil" }).tap()
  return page.getByRole("dialog")
}

async function swipe(page: Page, x: number, y: number, distance: number) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] })
  for (let i = 1; i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: y + (i * distance) / 10 }],
    })
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
  await cdp.detach()
}

test("una nota larga se desplaza al deslizar sobre el texto", async ({ page }) => {
  const note = await openReviewNote(page, 60)
  const paragraph = note.getByText("Párrafo 10", { exact: true })
  await paragraph.tap({ trial: true })
  const box = (await paragraph.boundingBox())!
  await swipe(page, box.x + 30, box.y + box.height / 2, -200)
  await expect.poll(async () => (await paragraph.boundingBox())!.y).toBeLessThan(box.y - 100)
  await expect(note).toBeVisible()
})

test("el asa del drawer permite cerrarlo con un gesto", async ({ page }) => {
  const note = await openReviewNote(page, 60)
  const handle = note.locator("[data-vaul-handle]")
  await handle.tap({ trial: true })
  const box = (await handle.boundingBox())!
  await swipe(page, box.x + box.width / 2, box.y + box.height / 2, 400)
  await expect(note).toBeHidden()
})

test("el drawer recupera su tamaño cuando se cierra el teclado tras perder el foco", async ({
  page,
}) => {
  const note = await openReviewNote(page)
  const title = note.getByRole("textbox", { name: "Título" })
  await title.tap()
  const initialHeight = await note.evaluate((el) => el.getBoundingClientRect().height)
  const resizeVisualViewport = (nextHeight: number) =>
    page.evaluate((height) => {
      const viewport = window.visualViewport!
      Object.defineProperty(viewport, "height", { configurable: true, value: height })
      viewport.dispatchEvent(new Event("resize"))
    }, nextHeight)
  // Emula un teclado que reduce solo el viewport visual (como en Safari).
  await resizeVisualViewport(500)
  await expect
    .poll(() => note.evaluate((el) => el.getBoundingClientRect().bottom))
    .toBeCloseTo(500, 0)
  await title.blur()
  await resizeVisualViewport(780)
  await resizeVisualViewport(844)
  await expect
    .poll(() => note.evaluate((el) => el.getBoundingClientRect().bottom))
    .toBeCloseTo(844, 0)
  await expect
    .poll(() => note.evaluate((el) => el.getBoundingClientRect().height))
    .toBeCloseTo(initialHeight, 0)
})

test("se puede minimizar el Agente de una nota sin configurar proveedor", async ({ page }) => {
  const note = await openReviewNote(page)
  await note.getByRole("button", { name: "Abrir Agente" }).tap()
  const agent = note.getByRole("complementary", { name: "Agente" })
  await expect(agent.getByText("Sin Proveedor")).toBeVisible()
  await agent.getByRole("button", { name: "Minimizar" }).tap({ timeout: 2000 })
  await expect(agent).toBeHidden()
  await expect(note.getByRole("button", { name: "Abrir Agente" })).toBeVisible()
})

test("el drawer del Agente se puede cerrar sin configurar proveedor", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("bita-storage", "local"))
  await page.goto("/")
  await page.getByRole("navigation").getByRole("button", { name: "Agente" }).tap()
  const agent = page.getByRole("dialog", { name: "Agente" })
  await expect(agent.getByText("Sin Proveedor")).toBeVisible()
  await agent.getByRole("button", { name: "Cerrar", exact: true }).tap()
  await expect(agent).toBeHidden()
})

test("los botones de la barra inferior tienen el mismo ancho y los íconos a la misma altura", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("bita-storage", "local"))
  await page.goto("/")
  const dock = page.getByRole("navigation", { name: "Navegación" })
  await expect(dock.getByRole("button", { name: "Agente" })).toBeVisible()
  const items = await dock.evaluate((nav) =>
    [...nav.children].map((item) => {
      const icon = item.querySelector("svg")!.getBoundingClientRect()
      return [item.getBoundingClientRect().width, icon.top, icon.width].map(Math.round).join()
    }),
  )
  expect(items).toHaveLength(4)
  expect(new Set(items).size).toBe(1)
})
