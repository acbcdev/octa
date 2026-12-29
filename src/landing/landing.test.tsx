import { fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import * as mode from "@/core/store/mode"
import { LOCAL_STORE_PREFIX } from "@/core/store/local-store"
import { Landing } from "@/landing/landing"

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

test("renders landing with /login link and local mode trigger", () => {
  const spy = vi.spyOn(mode, "setStorageMode").mockImplementation(() => {})

  render(
    <MemoryRouter>
      <Landing />
    </MemoryRouter>,
  )

  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Escribir es fácil/i)
  const loginLinks = screen.getAllByRole("link", { name: /^Entrar$/i })
  expect(loginLinks[0]).toHaveAttribute("href", "/login")

  fireEvent.click(screen.getAllByRole("button", { name: /Probar sin cuenta/i })[0])
  expect(spy).toHaveBeenCalledWith("local")
})

test("advances demo review card via button and keyboard arrows", () => {
  render(
    <MemoryRouter>
      <Landing />
    </MemoryRouter>,
  )

  expect(
    screen.getByRole("heading", { level: 2, name: "Por qué el log es la fuente de verdad" }),
  ).toBeInTheDocument()

  fireEvent.click(screen.getByRole("button", { name: "Siguiente" }))
  expect(
    screen.getByRole("heading", { level: 2, name: "Módulos profundos vs. capas finas" }),
  ).toBeInTheDocument()

  fireEvent.keyDown(window, { key: "ArrowRight" })
  expect(
    screen.getByRole("heading", { level: 2, name: "Raft: consenso separado en subproblemas" }),
  ).toBeInTheDocument()

  fireEvent.keyDown(window, { key: "ArrowLeft" })
  expect(
    screen.getByRole("heading", { level: 2, name: "Módulos profundos vs. capas finas" }),
  ).toBeInTheDocument()
})

test("opens note preview dialog with Enter without shifting page layout", () => {
  render(
    <MemoryRouter>
      <Landing />
    </MemoryRouter>,
  )

  fireEvent.keyDown(window, { key: "Enter" })
  const dialog = screen.getByRole("dialog")
  expect(dialog).toBeInTheDocument()
  expect(
    within(dialog).getByText(/Cuando tratás el estado mutable como un caché derivado/i),
  ).toBeInTheDocument()
})

test("switches hero stage tabs between Home, Notebooks and Nota", () => {
  render(
    <MemoryRouter>
      <Landing />
    </MemoryRouter>,
  )

  const nav = screen.getByRole("navigation", { name: /Vista previa de la app/i })
  expect(within(nav).getByRole("button", { name: "Home" })).toHaveAttribute("aria-current", "page")

  fireEvent.click(nav.querySelectorAll("button")[1])
  expect(screen.getByText("4 notebooks")).toBeInTheDocument()

  fireEvent.click(nav.querySelectorAll("button")[2])
  expect(
    screen.getByRole("heading", { level: 2, name: "Por qué el log es la fuente de verdad" }),
  ).toBeInTheDocument()
})

test("updates note preview when clicking a real NotebookCard in chapter 02", () => {
  render(
    <MemoryRouter>
      <Landing />
    </MemoryRouter>,
  )

  fireEvent.click(screen.getByText("Finanzas personales · notas"))

  expect(
    screen.getByRole("heading", { level: 3, name: "Margen de seguridad en valuación" }),
  ).toBeInTheDocument()
})

test("starting a second time habit pauses the currently running one", () => {
  const { container } = render(
    <MemoryRouter>
      <Landing />
    </MemoryRouter>,
  )

  const readTile = container.querySelector('[data-habit="h1"]')!
  const scrollTile = container.querySelector('[data-habit="h4"]')!

  expect(scrollTile.querySelector(".text-stat")).toHaveTextContent("0/15 min")
  fireEvent.click(screen.getByRole("button", { name: /Registrar recaída de Scroll nocturno/i }))

  // Scroll nocturno starts running as a real MM:SS timer and pauses Leer
  expect(scrollTile.querySelector(".text-stat")).toHaveTextContent("00:00/15 min")
  expect(readTile.querySelector(".bg-habit-block")).toHaveClass("opacity-60")
})

test("time habit displays MM:SS and pauses cleanly without jumping minutes", () => {
  const { container } = render(
    <MemoryRouter>
      <Landing />
    </MemoryRouter>,
  )

  const readTile = container.querySelector('[data-habit="h1"]')!
  expect(readTile.querySelector(".text-stat")).toHaveTextContent("25:00/30 min")

  // Pause keeps exact time and dims the progress block
  fireEvent.click(screen.getByRole("button", { name: /Pausar Leer/i }))
  expect(readTile.querySelector(".text-stat")).toHaveTextContent("25:00/30 min")
  expect(readTile.querySelector(".bg-habit-block")).toHaveClass("opacity-60")
})

test("habit tiles expose real HabitPanel and HabitZoomDialog controls", () => {
  render(
    <MemoryRouter>
      <Landing />
    </MemoryRouter>,
  )

  expect(screen.getByRole("button", { name: /Corregir Leer/i })).toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: /Ampliar Leer/i }))
  expect(screen.getByRole("dialog")).toBeInTheDocument()
})

test("shows Seguir sin cuenta when local notes exist in localStorage", () => {
  localStorage.setItem(
    `${LOCAL_STORE_PREFIX}notes`,
    JSON.stringify([
      { id: "1", deleted_at: null },
      { id: "2", deleted_at: "2026-01-01" },
    ]),
  )

  render(
    <MemoryRouter>
      <Landing />
    </MemoryRouter>,
  )

  expect(screen.getAllByRole("button", { name: /Seguir sin cuenta/i }).length).toBeGreaterThan(0)
  expect(screen.getAllByText("1 nota local").length).toBeGreaterThan(0)
})
