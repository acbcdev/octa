import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, expect, test, vi } from "vitest"

const signIn = vi.hoisted(() => vi.fn())

vi.mock("@/core/store", () => ({
  store: { auth: { signIn } },
}))

import { Login } from "@/login/login"

beforeEach(() => {
  vi.clearAllMocks()
  signIn.mockResolvedValue(undefined)
})

test("renders magic link form", () => {
  render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>,
  )
  expect(screen.getByPlaceholderText("tu@email.com")).toBeInTheDocument()
  expect(screen.getByRole("button", { name: /magic link/i })).toBeInTheDocument()
})

test("submitting magic link form forwards next query param to signIn", async () => {
  render(
    <MemoryRouter initialEntries={["/login?next=%2Foauth%2Fconsent%3Fauthorization_id%3Dabc"]}>
      <Login />
    </MemoryRouter>,
  )

  fireEvent.change(screen.getByPlaceholderText("tu@email.com"), {
    target: { value: "ana@example.com" },
  })
  fireEvent.click(screen.getByRole("button", { name: /magic link/i }))

  await waitFor(() => {
    expect(signIn).toHaveBeenCalledWith("ana@example.com", "/oauth/consent?authorization_id=abc")
  })
})

test("submitting magic link form without next passes undefined", async () => {
  render(
    <MemoryRouter initialEntries={["/login"]}>
      <Login />
    </MemoryRouter>,
  )

  fireEvent.change(screen.getByPlaceholderText("tu@email.com"), {
    target: { value: "ana@example.com" },
  })
  fireEvent.click(screen.getByRole("button", { name: /magic link/i }))

  await waitFor(() => {
    expect(signIn).toHaveBeenCalledWith("ana@example.com", undefined)
  })
})
