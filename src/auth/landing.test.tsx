import { fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import * as mode from "@/core/store/mode"
import { Landing } from "@/auth/landing"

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

test("advances demo review card when clicking Siguiente", () => {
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
})

test("shows Seguir sin cuenta when local notes exist in localStorage", () => {
  localStorage.setItem(
    "bita-local:notes",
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
