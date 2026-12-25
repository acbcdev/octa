import { fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { MobileDock } from "@/shell/mobile-chrome"
import { SidebarProvider } from "@/core/ui/sidebar"

const scroller = { current: null }

test("el dock muestra el ícono del Agente solo si hay onAgent", () => {
  const onAgent = vi.fn()
  const { rerender } = render(
    <MemoryRouter>
      <SidebarProvider>
        <MobileDock scroller={scroller} home onSearch={() => {}} onAgent={onAgent} />
      </SidebarProvider>
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByRole("button", { name: "Agente" }))
  expect(onAgent).toHaveBeenCalled()
  rerender(
    <MemoryRouter>
      <SidebarProvider>
        <MobileDock scroller={scroller} home onSearch={() => {}} />
      </SidebarProvider>
    </MemoryRouter>,
  )
  expect(screen.queryByRole("button", { name: "Agente" })).toBeNull()
})
