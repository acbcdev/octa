import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { todayKey } from "@/core/lib/day"
import { dayKey } from "@/core/lib/day-key"
import type { DueItem } from "@/core/types/database"
import { DueSection } from "@/due/due-section"
import { renderApp } from "@/test/harness"

vi.mock("@/core/store", async () => {
  const { localStore } = await import("@/core/store/local-store")
  return { store: localStore() }
})

const plugin = {
  granted: false,
  checkPermissions: async () => ({ display: plugin.granted ? "granted" : "denied" }),
  requestPermissions: async () => {
    plugin.granted = true
    return { display: "granted" }
  },
  cancel: vi.fn().mockResolvedValue(undefined),
  createChannel: vi.fn().mockResolvedValue(undefined),
  schedule: vi.fn().mockResolvedValue({ notifications: [] }),
}
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: plugin }))

const inDays = (n: number) => {
  const d = new Date()
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n))
}
const due = (over: Partial<DueItem> = {}): DueItem => ({
  id: crypto.randomUUID(),
  user_id: "u",
  name: "Netflix",
  day: inDays(3),
  cycle: "month",
  amount: 20,
  currency: "USD",
  remind_days: 3,
  deleted_at: null,
  created_at: "2026-12-01T00:00:00Z",
  ...over,
})
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Guardar" }))

test("agrega una Suscripción y la muestra con su monto y cuánto falta", async () => {
  const { store } = renderApp(<DueSection />)
  fireEvent.click(await screen.findByRole("button", { name: "Agregar" }))
  await screen.findByLabelText("Nombre")
  change("Nombre", " Spotify ")
  change("Monto", "12.5")
  change("Próximo cobro", inDays(5))
  submit()
  const row = await screen.findByRole("button", { name: /^Spotify/ })
  expect(row).toHaveTextContent("En 5 días")
  expect(row).toHaveTextContent("12,50")
  expect(screen.getByText(/al mes$/)).toBeInTheDocument()
  await waitFor(async () =>
    expect((await store.snapshot()).due).toEqual([
      expect.objectContaining({
        name: "Spotify",
        cycle: "month",
        amount: 12.5,
        currency: "USD",
        day: inDays(5),
        remind_days: 3,
      }),
    ]),
  )
})

test("una Fecha no pide monto ni frecuencia y se guarda sin ellos", async () => {
  const { store } = renderApp(<DueSection />, {}, { route: "/?due=1" })
  fireEvent.click(await screen.findByRole("radio", { name: "Fecha" }))
  expect(screen.queryByLabelText("Monto")).toBeNull()
  expect(screen.queryByLabelText("Frecuencia")).toBeNull()
  change("Nombre", "Pasaporte")
  change("Vence", inDays(40))
  submit()
  await screen.findByRole("button", { name: /^Pasaporte/ })
  await waitFor(async () =>
    expect((await store.snapshot()).due).toEqual([
      expect.objectContaining({ cycle: null, amount: null, currency: null, remind_days: 30 }),
    ]),
  )
})

test("editar sin tocar la fecha conserva el día original del cobro", async () => {
  const day = "2020-01-31"
  const { store } = renderApp(<DueSection />, { due: [due({ day })] })
  fireEvent.click(await screen.findByRole("button", { name: /^Netflix/ }))
  expect((screen.getByLabelText("Próximo cobro") as HTMLInputElement).value >= todayKey()).toBe(
    true,
  )
  change("Monto", "25")
  submit()
  await waitFor(async () =>
    expect((await store.snapshot()).due[0]).toMatchObject({ amount: 25, day }),
  )
})

test("una Fecha vencida va primero y deja de estarlo con el día nuevo", async () => {
  renderApp(<DueSection />, {
    due: [
      due(),
      due({ name: "Seguro", cycle: null, amount: null, currency: null, day: inDays(-2) }),
    ],
  })
  const rows = await screen.findAllByRole("listitem")
  expect(rows[0]).toHaveTextContent("Venció hace 2 días")
  fireEvent.click(within(rows[0]).getByRole("button"))
  change("Vence", inDays(365))
  submit()
  await waitFor(() => expect(screen.queryByText(/Venció/)).toBeNull())
})

test("borrar pide confirmación y es un borrado lógico", async () => {
  renderApp(<DueSection />, { due: [due()] })
  fireEvent.click(await screen.findByRole("button", { name: /^Netflix/ }))
  fireEvent.click(screen.getByRole("button", { name: "Borrar Netflix" }))
  fireEvent.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Borrar" }),
  )
  await waitFor(() => expect(screen.queryByRole("listitem")).toBeNull())
  const rows = JSON.parse(localStorage.getItem("bita-local:due_items")!)
  expect(rows[0].deleted_at).toEqual(expect.any(String))
})

test("muestra las 5 más próximas y el resto al pedirlo; S abre el alta", async () => {
  renderApp(<DueSection />, {
    due: Array.from({ length: 7 }, (_, i) => due({ name: `Cosa ${i}`, day: inDays(i + 1) })),
  })
  expect(await screen.findAllByRole("listitem")).toHaveLength(5)
  fireEvent.click(screen.getByRole("button", { name: "Ver 2 más" }))
  expect(screen.getAllByRole("listitem")).toHaveLength(7)
  fireEvent.keyDown(document, { key: "s", code: "KeyS" })
  expect(await screen.findByRole("dialog", { name: "Agregar" })).toBeInTheDocument()
})

test("cambiar sólo el tipo guarda la fecha que se ve", async () => {
  const { store } = renderApp(<DueSection />, { due: [due({ day: "2020-01-15" })] })
  fireEvent.click(await screen.findByRole("button", { name: /^Netflix/ }))
  const shown = (screen.getByLabelText("Próximo cobro") as HTMLInputElement).value
  fireEvent.click(screen.getByRole("radio", { name: "Fecha" }))
  submit()
  await waitFor(async () =>
    expect((await store.snapshot()).due[0]).toMatchObject({ cycle: null, day: shown }),
  )
})

test("cambiar sólo la frecuencia guarda la fecha que se ve", async () => {
  const { store } = renderApp(<DueSection />, { due: [due({ day: "2020-01-15" })] })
  fireEvent.click(await screen.findByRole("button", { name: /^Netflix/ }))
  const shown = (screen.getByLabelText("Próximo cobro") as HTMLInputElement).value
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Frecuencia" }), { key: "Enter" })
  fireEvent.keyDown(await screen.findByRole("option", { name: "Anual" }), { key: "Enter" })
  submit()
  await waitFor(async () =>
    expect((await store.snapshot()).due[0]).toMatchObject({ cycle: "year", day: shown }),
  )
})

test("con el permiso recién dado, el primer aviso queda programado sin reabrir la app", async () => {
  const win = window as Window & { Capacitor?: unknown }
  win.Capacitor = { isNativePlatform: () => true }
  try {
    renderApp(<DueSection />, { due: [due({ day: inDays(20) })] })
    fireEvent.click(await screen.findByRole("button", { name: /^Netflix/ }))
    submit()
    await waitFor(() => expect(plugin.schedule).toHaveBeenCalled())
    expect(plugin.schedule.mock.calls[0][0].notifications[0]).toMatchObject({ title: "Netflix" })
  } finally {
    delete win.Capacitor
  }
})
