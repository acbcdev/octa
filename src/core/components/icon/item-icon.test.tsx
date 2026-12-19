import { render } from "@testing-library/react"
import { Target } from "lucide-react"
import { ItemIcon } from "@/core/components/icon"

test("dibuja preset lucide con y sin tinte", () => {
  const { container, rerender } = render(<ItemIcon icon="lucide:Book" />)
  const svg = container.querySelector("svg")
  expect(svg).toBeInTheDocument()
  expect(svg).not.toHaveClass("text-red-500")

  rerender(<ItemIcon icon="lucide:Book|text-red-500" />)
  expect(container.querySelector("svg")).toHaveClass("text-red-500")

  rerender(<ItemIcon icon="lucide:Book|text-invalido" />)
  expect(container.querySelector("svg")).not.toHaveClass("text-invalido")
})

test("dibuja imágenes https y data:image/ (Modo local) como <img>", () => {
  const httpsUrl = "https://x.supabase.co/storage/v1/object/public/course-icons/a/b"
  const { container, rerender } = render(<ItemIcon icon={httpsUrl} />)
  expect(container.querySelector("img")).toHaveAttribute("src", httpsUrl)

  const dataUrl = "data:image/png;base64,iVBORw0KGgo="
  rerender(<ItemIcon icon={dataUrl} />)
  expect(container.querySelector("img")).toHaveAttribute("src", dataUrl)
  expect(container.textContent).toBe("")
})

test("dibuja emoji como texto", () => {
  const { container } = render(<ItemIcon icon="🚀" />)
  expect(container.querySelector("span")).toHaveTextContent("🚀")
})

test("cae al fallback cuando está vacío o el preset lucide no es válido", () => {
  const { container, rerender } = render(<ItemIcon icon={null} />)
  expect(container.querySelector("svg")).toBeInTheDocument()

  for (const icon of ["lucide:NoExiste", "lucide:constructor"]) {
    rerender(<ItemIcon icon={icon} fallback={Target} />)
    expect(container.querySelector("svg")).toBeInTheDocument()
    expect(container.textContent).toBe("")
  }
})
