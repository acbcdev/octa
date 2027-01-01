import { expect, test, type Page } from "@playwright/test"
import { fakeSupabase, sleep } from "./fake-supabase"

// Counterexamples of docs/tla, replayed in the real app against a server whose order we control.

test.use({ actionTimeout: 5000 })

const HABIT = {
  id: "h1",
  name: "Agua",
  icon: null,
  kind: "good",
  metric: "count",
  target: 8,
  period: "day",
  days: null,
  tracks: null,
}
const text = (t: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: t }] }],
})
const NOTE = { notebook_id: "b1", kind: "note", imported: false, updated_at: "2026-01-01" }
const NOTES = {
  notebooks: [{ id: "b1", name: "Libro", status: "active", imported: false }],
  notes: [
    { ...NOTE, id: "n1", title: "Uno", content: text("viejo"), position: 1 },
    { ...NOTE, id: "n2", title: "Dos", content: text("otra"), position: 2 },
  ],
}

const plus = (page: Page) => page.getByRole("button", { name: "Registrar Agua" }).first()
const bodyOf = (rows: Record<string, unknown>[]) => JSON.stringify(rows[0].content)

test("two taps that reach the server in the other order both count", async ({ page }) => {
  const api = await fakeSupabase(page, { habits: [HABIT] })
  let writes = 0
  api.gates.before = async ({ method, table }) => {
    if (method === "POST" && table === "habit_log" && ++writes === 1) await sleep(1200)
  }
  await page.goto("/")
  await plus(page).click()
  await plus(page).click()
  await sleep(2500)
  expect(api.rows("habit_log")[0]?.amount).toBe(2)
})

test("a tap the server rejects once counts, and so do the ones after it", async ({ page }) => {
  const api = await fakeSupabase(page, { habits: [HABIT] })
  let writes = 0
  api.gates.before = async ({ method, table }) => {
    if (method !== "POST" || table !== "habit_log") return
    const turn = ++writes
    await sleep(turn === 1 ? 600 : 1200)
    return { fail: turn === 1 }
  }
  await page.goto("/")
  await plus(page).click()
  await plus(page).click()
  await sleep(900) // the first one failed, the second is still on its way
  await plus(page).click()
  await sleep(7000)
  expect(api.rows("habit_log")[0]?.amount).toBe(3)
})

test("coming back to the tab while a tap is on its way keeps it", async ({ page }) => {
  const api = await fakeSupabase(page, { habits: [HABIT] })
  api.gates.before = async ({ method, table }) => {
    if (method === "POST" && table === "habit_log") await sleep(1000)
  }
  await page.goto("/")
  await plus(page).click()
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")))
  await sleep(500)
  await plus(page).click()
  await sleep(3500)
  expect(api.rows("habit_log")[0]?.amount).toBe(2)
})

test("the time of a paused timer survives a save that fails", async ({ page }) => {
  const api = await fakeSupabase(page, {
    habits: [{ ...HABIT, name: "Leer", metric: "time", target: 3600 }],
  })
  let writes = 0
  api.gates.before = ({ method, table }) => {
    if (method === "POST" && table === "habit_log") return { fail: ++writes === 1 }
  }
  await page.goto("/")
  await page.getByRole("button", { name: "Registrar Leer" }).first().click()
  await sleep(2500)
  await page.getByRole("button", { name: "Pausar Leer" }).first().click()
  await sleep(4000)
  expect(api.rows("habit_log")[0]?.amount).toBeGreaterThanOrEqual(2)
})

test("renaming from the index survives a save on its way", async ({ page }) => {
  const api = await fakeSupabase(page, NOTES)
  api.gates.before = async ({ method, body }) => {
    if (method === "PATCH" && body.content) await sleep(3000)
  }
  await page.goto("/notebook/b1/n1")
  await page.locator(".tiptap").click()
  await page.keyboard.type("nuevo ")
  await sleep(900) // the autosave left with the old title
  await page.getByRole("button", { name: "Uno", exact: true }).dblclick()
  await page.getByLabel("Renombrar nota").fill("Renombrada")
  await page.keyboard.press("Enter")
  await sleep(5000)
  expect(api.rows("notes")[0].title).toBe("Renombrada")
  expect(bodyOf(api.rows("notes"))).toContain("nuevo")
})

test("a note opened while its rename is on its way keeps the new title", async ({ page }) => {
  const api = await fakeSupabase(page, NOTES)
  api.gates.before = async ({ method, body }) => {
    if (method === "PATCH" && !body.content) await sleep(3000)
  }
  await page.goto("/notebook/b1/n2")
  await expect(page.locator(".tiptap")).toContainText("otra")
  const row = page.getByRole("button", { name: "Uno", exact: true }).locator("xpath=..")
  await row.hover()
  await row.getByRole("button", { name: "Acciones de la nota" }).click()
  await page.getByRole("menuitem", { name: "Renombrar" }).click()
  await page.getByLabel("Renombrar nota").fill("Renombrada")
  await page.keyboard.press("Enter")
  await page.getByRole("button", { name: "Renombrada", exact: true }).click()
  await expect(page.locator(".tiptap")).toContainText("viejo")
  await page.locator(".tiptap").click()
  await page.keyboard.type("nuevo ")
  await sleep(5500)
  expect(api.rows("notes")[0].title).toBe("Renombrada")
  expect(bodyOf(api.rows("notes"))).toContain("nuevo")
})

test("reopening a note shows the last text when an old answer arrives late", async ({ page }) => {
  const api = await fakeSupabase(page, NOTES)
  let reads = 0
  api.gates.before = async ({ method, body }) => {
    if (method === "PATCH" && body.content) await sleep(1500)
  }
  api.gates.after = async ({ method, table, query }) => {
    if (method === "GET" && table === "notes" && query.get("id") === "eq.n1" && ++reads === 2)
      await sleep(2500)
  }
  await page.goto("/notebook/b1/n1")
  const editor = page.locator(".tiptap")
  await editor.click()
  await page.keyboard.type("nuevo ")
  const open = (name: string) => page.getByRole("button", { name, exact: true }).click()
  await open("Dos") // saves the first note, slowly
  await expect(editor).toContainText("otra")
  await open("Uno") // asks for it before the save lands
  await expect(editor).toContainText("nuevo")
  await open("Dos")
  await sleep(3500) // the save lands, then the old answer arrives
  await open("Uno")
  await expect(editor).toContainText("viejo")
  await expect(editor).toContainText("nuevo", { timeout: 1000 })
})

test("an Agent change elsewhere keeps what is being typed", async ({ page }) => {
  const api = await fakeSupabase(page, NOTES)
  await page.addInitScript(() => {
    localStorage.setItem("bita-agent-approval", "skip")
    const models = [{ id: "m", name: "m", visible: true }]
    const p = { id: "p", kind: "openai-compatible", name: "P", apiKey: "x", models }
    const providers = [{ ...p, baseUrl: "http://fake-model.test/v1" }]
    const active = { providerId: "p", modelId: "m" }
    localStorage.setItem("bita-agent-provider", JSON.stringify({ providers, active }))
  })
  let asked = 0
  await page.route("http://fake-model.test/**", async (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    const call = {
      index: 0,
      id: "c1",
      type: "function",
      function: {
        name: "create",
        arguments: JSON.stringify({ entity: "notebook", name: "Correr" }),
      },
    }
    const first = ++asked === 1
    if (first) await sleep(2500) // the model thinks while the user goes on writing
    const delta = first ? { role: "assistant", tool_calls: [call] } : { content: "Listo" }
    const chunk = (d: object, finish_reason: string | null) =>
      `data: ${JSON.stringify({ id: "1", object: "chat.completion.chunk", created: 1, model: "m", choices: [{ index: 0, delta: d, finish_reason }] })}\n\n`
    return route.fulfill({
      headers: { ...headers, "content-type": "text/event-stream" },
      body: chunk(delta, null) + chunk({}, first ? "tool_calls" : "stop") + "data: [DONE]\n\n",
    })
  })
  await page.goto("/notebook/b1/n1")
  await page.getByRole("button", { name: "Ir a Agente" }).click()
  await page.getByLabel("Mensaje al Agente").fill("creá el notebook Correr")
  await page.keyboard.press("Enter")
  const editor = page.locator(".tiptap").first()
  await editor.click()
  await page.keyboard.type("lo que escribo mientras tanto sigue aca entero", { delay: 80 })
  await sleep(2000)
  expect(api.rows("notebooks").map((b) => b.name)).toContain("Correr")
  await expect(editor).toContainText("lo que escribo mientras tanto sigue aca entero")
  expect(bodyOf(api.rows("notes"))).toContain("lo que escribo mientras tanto sigue aca entero")
})
