import * as Sentry from "@sentry/react"
import { toast } from "sonner"
import { onMutationError } from "@/core/lib/report"

vi.mock("@sentry/react", () => ({ captureException: vi.fn() }))
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }))

test("una mutation fallida se reporta a Sentry y sigue mostrando el toast", () => {
  const e = new Error("Ya existe un skill con ese nombre")
  onMutationError(e)
  expect(Sentry.captureException).toHaveBeenCalledWith(e)
  expect(toast.error).toHaveBeenCalledWith("Ya existe un skill con ese nombre")
})

test("a network failure shows a readable toast", () => {
  onMutationError(new Error("TypeError: Failed to fetch"))
  expect(toast.error).toHaveBeenCalledWith("Sin conexión. El cambio no se guardó.", {
    id: "offline",
  })
})

test("a server error does not reach the user as raw jargon", () => {
  onMutationError(Object.assign(new Error("violates row-level security"), { code: "42501" }))
  expect(toast.error).toHaveBeenCalledWith("No se guardó el cambio. Probá de nuevo.")
})
