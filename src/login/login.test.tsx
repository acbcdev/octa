import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, expect, test, vi } from "vitest"

const signIn = vi.hoisted(() => vi.fn())
const verifyOtp = vi.hoisted(() => vi.fn())

vi.mock("@/core/store", () => ({
  store: { auth: { signIn, verifyOtp } },
}))

import { Login } from "@/login/login"

beforeEach(() => {
  vi.clearAllMocks()
  signIn.mockResolvedValue(undefined)
  verifyOtp.mockResolvedValue(undefined)
})

test("renders OTP email form", () => {
  render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>,
  )
  expect(screen.getByPlaceholderText("tu@email.com")).toBeInTheDocument()
  expect(screen.getByRole("button", { name: /siguiente/i })).toBeInTheDocument()
})

test("submitting email calls signIn without next and advances to 8-digit code step", async () => {
  render(
    <MemoryRouter initialEntries={["/login?next=%2Foauth%2Fconsent%3Fauthorization_id%3Dabc"]}>
      <Login />
    </MemoryRouter>,
  )

  fireEvent.change(screen.getByPlaceholderText("tu@email.com"), {
    target: { value: "ana@example.com" },
  })
  fireEvent.click(screen.getByRole("button", { name: /siguiente/i }))

  await waitFor(() => {
    expect(signIn).toHaveBeenCalledWith("ana@example.com")
  })

  const codeInput = await screen.findByLabelText(/código/i)
  expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["Revisá tu correo"])
  expect(codeInput).toHaveAttribute("inputmode", "numeric")
  expect(codeInput).toHaveAttribute("autocomplete", "one-time-code")
})

test("submitting 8-digit code calls verifyOtp with email and code", async () => {
  render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>,
  )

  fireEvent.change(screen.getByPlaceholderText("tu@email.com"), {
    target: { value: "ana@example.com" },
  })
  fireEvent.click(screen.getByRole("button", { name: /siguiente/i }))

  const codeInput = await screen.findByLabelText(/código/i)
  fireEvent.change(codeInput, { target: { value: "12a34 56789" } })
  // Se muestra en dos grupos de cuatro; a Supabase van los ocho dígitos pelados (abajo).
  expect(codeInput).toHaveValue("1234 5678")

  fireEvent.click(screen.getByRole("button", { name: /^entrar$/i }))

  await waitFor(() => {
    expect(verifyOtp).toHaveBeenCalledWith("ana@example.com", "12345678")
  })
})

test("invalid or expired code shows error with resend and change-email exits", async () => {
  verifyOtp.mockRejectedValueOnce(new Error("Token has expired or is invalid"))

  render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>,
  )

  fireEvent.change(screen.getByPlaceholderText("tu@email.com"), {
    target: { value: "ana@example.com" },
  })
  fireEvent.click(screen.getByRole("button", { name: /siguiente/i }))

  const codeInput = await screen.findByLabelText(/código/i)
  fireEvent.change(codeInput, { target: { value: "00000000" } })
  fireEvent.click(screen.getByRole("button", { name: /^entrar$/i }))

  expect(await screen.findByRole("alert")).toHaveTextContent(/inválido o vencido/i)

  // Resend exit
  fireEvent.click(screen.getByRole("button", { name: /pedir otro código/i }))
  await waitFor(() => {
    expect(signIn).toHaveBeenCalledTimes(2)
  })
  expect(screen.queryByRole("alert")).not.toBeInTheDocument()

  // Change email exit
  fireEvent.click(screen.getByRole("button", { name: /usar otro email/i }))
  expect(await screen.findByPlaceholderText("tu@email.com")).toBeInTheDocument()
})
