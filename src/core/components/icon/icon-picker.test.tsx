import { useState } from "react"
import { fireEvent, screen, waitFor } from "@testing-library/react"
import { toast } from "sonner"
import { ItemIcon } from "@/core/components/icon"
import { IconPicker } from "@/core/components/icon/icon-picker"
import { renderApp } from "@/test/harness"

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }))

beforeEach(() => vi.clearAllMocks())

function open(icon: string | null = null, onChange = vi.fn()) {
  renderApp(<IconPicker icon={icon} onChange={onChange} />)
  fireEvent.click(screen.getByLabelText("Icono del notebook"))
  return { onChange, popover: screen.getByRole("dialog") }
}

const search = () => screen.getByLabelText("Buscar icono o emoji")

test("pegar una imagen la sube contra localStore y devuelve data:image/ renderizable", async () => {
  const { onChange, popover } = open()
  const png = new File(["png-bytes"], "foto.png", { type: "image/png" })

  fireEvent.paste(popover, { clipboardData: { files: [png] } })

  await waitFor(() =>
    expect(onChange).toHaveBeenCalledWith(expect.stringMatching(/^data:image\/png;base64,/)),
  )
  const uploaded = onChange.mock.calls[0][0] as string
  const { container } = renderApp(<ItemIcon icon={uploaded} />)
  expect(container.querySelector("img")).toHaveAttribute("src", uploaded)
})

test("pegar una imagen demasiado grande para localStore avisa con error", async () => {
  const { onChange, popover } = open()
  const huge = new File([new Uint8Array(600_000)], "gigante.png", { type: "image/png" })

  fireEvent.paste(popover, { clipboardData: { files: [huge] } })

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo subir la imagen"))
  expect(onChange).not.toHaveBeenCalled()
})

// El guard de tipo corta antes de cualquier await, así que no hay nada que esperar.
test("pegar algo que no es imagen no sube nada", () => {
  const { onChange, popover } = open()
  const pdf = new File(["x"], "apunte.pdf", { type: "application/pdf" })

  fireEvent.paste(popover, { clipboardData: { files: [pdf] } })

  expect(toast.error).toHaveBeenCalledWith("Eso no es una imagen")
  expect(onChange).not.toHaveBeenCalled()
})

// Copiar desde Finder o arrastrar desde otra pestaña llega sin File: antes moría en silencio.
test("pegar sin imagen en Subir avisa en vez de no hacer nada", () => {
  const { popover } = open()
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Subir" }))

  fireEvent.paste(popover, { clipboardData: { files: [] } })

  expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/No llegó ninguna imagen/))
})

test("elegir un preset lo setea y cierra el popover", async () => {
  const { onChange } = open()

  fireEvent.click(screen.getByLabelText("Terminal"))

  expect(onChange).toHaveBeenCalledWith("lucide:Terminal")
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
})

test("marca como seleccionado el preset activo aunque tenga tinte aplicado", () => {
  open("lucide:Terminal|text-red-500")

  expect(screen.getByLabelText("Terminal")).toHaveAttribute("aria-pressed", "true")
  expect(screen.getByLabelText("Book")).toHaveAttribute("aria-pressed", "false")
})

test("ciclar el color aplica, avanza y quita el tinte sobre el preset activo", () => {
  const onChange = vi.fn()
  function Controlled({ initial }: { initial: string }) {
    const [icon, setIcon] = useState<string | null>(initial)
    return (
      <IconPicker
        icon={icon}
        onChange={(v) => {
          setIcon(v)
          onChange(v)
        }}
      />
    )
  }

  renderApp(<Controlled initial="lucide:Book" />)
  fireEvent.click(screen.getByLabelText("Icono del notebook"))

  fireEvent.click(screen.getByLabelText("Cambiar color del ícono"))
  expect(onChange).toHaveBeenLastCalledWith("lucide:Book|text-red-500")
  expect(screen.getByLabelText("Book")).toHaveAttribute("aria-pressed", "true")

  // 7 tintes en total → 7 clicks más vuelven a sin tinte.
  for (let i = 0; i < 7; i++) {
    fireEvent.click(screen.getByLabelText("Cambiar color del ícono"))
  }
  expect(onChange).toHaveBeenLastCalledWith("lucide:Book")
})

test("elegir un emoji lo guarda crudo y cierra el popover", async () => {
  const { onChange } = open()

  // Radix activa la pestaña en mousedown, no en click.
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Emojis" }))
  fireEvent.click(screen.getByLabelText("🚀"))

  expect(onChange).toHaveBeenCalledWith("🚀")
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
})

test("el buscador filtra presets por nombre", () => {
  open()

  fireEvent.change(search(), { target: { value: "term" } })

  expect(screen.getByLabelText("Terminal")).toBeInTheDocument()
  expect(screen.queryByLabelText("Book")).not.toBeInTheDocument()
})

test("el buscador encuentra emojis por su nombre en español", () => {
  open()

  fireEvent.mouseDown(screen.getByRole("tab", { name: "Emojis" }))
  fireEvent.change(search(), { target: { value: "cohe" } })

  expect(screen.getByLabelText("🚀")).toBeInTheDocument()
  expect(screen.queryByLabelText("🍕")).not.toBeInTheDocument()
})

test("el buscador encuentra presets por keyword en español, sin tildes y con varios términos", () => {
  open()

  fireEvent.change(search(), { target: { value: "termometro" } })
  expect(screen.getByLabelText("Thermometer")).toBeInTheDocument()

  fireEvent.change(search(), { target: { value: "libro abierto" } })
  expect(screen.getByLabelText("BookOpen")).toBeInTheDocument()
  expect(screen.queryByLabelText("Book")).not.toBeInTheDocument()
})

test("tipear y Enter elige el primer resultado", () => {
  const { onChange } = open()

  fireEvent.change(search(), { target: { value: "cerebro" } })
  fireEvent.keyDown(search(), { key: "Enter" })

  expect(onChange).toHaveBeenCalledWith("lucide:Brain")
})

// matchMedia del setup no matchea → 7 columnas (layout mobile).
test("las flechas mueven la celda marcada y Enter la elige", () => {
  const { onChange } = open()

  fireEvent.keyDown(search(), { key: "ArrowDown" }) // entra a la grilla: Book
  fireEvent.keyDown(search(), { key: "ArrowRight" }) // Bookmark
  fireEvent.keyDown(search(), { key: "ArrowDown" }) // 7 más abajo: Newspaper
  expect(screen.getByLabelText("Newspaper")).toHaveAttribute("data-active")
  fireEvent.keyDown(search(), { key: "Enter" })

  expect(onChange).toHaveBeenCalledWith("lucide:Newspaper")
})
