import { fireEvent, screen, waitFor } from "@testing-library/react"
import { useLocation } from "react-router-dom"
import { App } from "@/app"
import { notebook, renderApp } from "@/test/harness"

function LocationProbe() {
  const { pathname } = useLocation()
  return <output data-testid="pathname">{pathname}</output>
}

// El shell escribe la barra de estado del navegador: jsdom no trae el <meta> de index.html.
beforeAll(() => {
  const meta = document.createElement("meta")
  meta.name = "theme-color"
  document.head.append(meta)
})

// Bug: el shell y Ajustes leían "bita-sb" por separado; cambiarlo en Ajustes no movía el sidebar
// hasta recargar.
test("Ajustes → Sidebar: Colapsado colapsa el sidebar del shell al instante", async () => {
  renderApp(<App />)
  const sidebar = () => document.querySelector('[data-slot="sidebar"]')
  await waitFor(() => expect(sidebar()).toHaveAttribute("data-state", "expanded"))

  fireEvent.keyDown(document.body, { key: ",", code: "Comma", metaKey: true, ctrlKey: true })
  // Ajustes carga lazy: bajo la suite completa el import supera el timeout default de 1s.
  const tab = await screen.findByRole("tab", { name: "Sidebar" }, { timeout: 5000 })
  fireEvent.mouseDown(tab, { button: 0 })
  fireEvent.click(await screen.findByRole("radio", { name: "Colapsado" }))

  await waitFor(() => expect(sidebar()).toHaveAttribute("data-state", "collapsed"))
})

test("g>h y g>1 quedan bloqueados mientras hay un dialog abierto", async () => {
  const nb = notebook({ id: "nb1", name: "Física" })
  renderApp(
    <>
      <App />
      <LocationProbe />
    </>,
    { notebooks: [nb] },
    { route: "/notebook/nb1" },
  )
  await waitFor(() => expect(screen.getByTestId("pathname")).toHaveTextContent("/notebook/nb1"))

  // Abrir un dialog real del shell (Cheatsheet via ⌘/)
  fireEvent.keyDown(document.body, { key: "/", code: "Slash", metaKey: true, ctrlKey: true })
  await waitFor(() =>
    expect(document.querySelector('[role="dialog"][data-state="open"]')).not.toBeNull(),
  )

  // Con dialog abierto, g>h no navega al home
  fireEvent.keyDown(document.body, { key: "g", code: "KeyG" })
  fireEvent.keyDown(document.body, { key: "h", code: "KeyH" })
  expect(screen.getByTestId("pathname")).toHaveTextContent("/notebook/nb1")

  // Cerrar el dialog y verificar que g>h sí navega
  fireEvent.keyDown(document.body, { key: "/", code: "Slash", metaKey: true, ctrlKey: true })
  await waitFor(() =>
    expect(document.querySelector('[role="dialog"][data-state="open"]')).toBeNull(),
  )

  fireEvent.keyDown(document.body, { key: "g", code: "KeyG" })
  fireEvent.keyDown(document.body, { key: "h", code: "KeyH" })
  await waitFor(() => expect(screen.getByTestId("pathname")).toHaveTextContent("/"))

  // En el home con dialog abierto, g>1 no navega al notebook
  fireEvent.keyDown(document.body, { key: "/", code: "Slash", metaKey: true, ctrlKey: true })
  await waitFor(() =>
    expect(document.querySelector('[role="dialog"][data-state="open"]')).not.toBeNull(),
  )

  fireEvent.keyDown(document.body, { key: "g", code: "KeyG" })
  fireEvent.keyDown(document.body, { key: "1", code: "Digit1" })
  expect(screen.getByTestId("pathname")).toHaveTextContent("/")

  // Al cerrar el dialog, g>1 vuelve a navegar al primer notebook
  fireEvent.keyDown(document.body, { key: "/", code: "Slash", metaKey: true, ctrlKey: true })
  await waitFor(() =>
    expect(document.querySelector('[role="dialog"][data-state="open"]')).toBeNull(),
  )

  fireEvent.keyDown(document.body, { key: "g", code: "KeyG" })
  fireEvent.keyDown(document.body, { key: "1", code: "Digit1" })
  await waitFor(() => expect(screen.getByTestId("pathname")).toHaveTextContent("/notebook/nb1"))
})
