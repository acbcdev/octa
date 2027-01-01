import { render, screen } from "@testing-library/react"
import { HabitGraph } from "@/habits/habit-graph"
import { habit } from "@/test/harness"

// Radix Select reads this; jsdom does not have it.
Element.prototype.hasPointerCapture ??= () => false

afterEach(() => vi.useRealTimers())

// 1 Jan 2027 is a Friday: its week belongs to 2026 (the week's Thursday decides the year).
test("in the first days of January the graph opens on the page that holds today", () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(new Date(2027, 0, 1, 12))
  render(<HabitGraph habit={habit({ created_at: "2026-06-01T12:00:00Z" })} log={[]} />)
  expect(screen.getByRole("combobox", { name: "Período del historial" })).toHaveTextContent("2026")
})
