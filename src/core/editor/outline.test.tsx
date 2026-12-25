import { act, fireEvent, render, waitFor } from "@testing-library/react"
import { useRef } from "react"
import { Outline } from "@/core/editor/outline"

// Mock controlable de IntersectionObserver (el de src/test/setup.ts es no-op): guarda el callback
// para simular "este heading cruzó el borde superior" desde el test.
let intersectionCallback:
  | ((entries: { target: Element; isIntersecting: boolean }[]) => void)
  | null = null
class MockIntersectionObserver {
  constructor(cb: (entries: { target: Element; isIntersecting: boolean }[]) => void) {
    intersectionCallback = cb
  }
  observe() {}
  disconnect() {}
}
vi.stubGlobal("IntersectionObserver", MockIntersectionObserver)

// El Outline solo necesita un host con HTML: no sabe nada de Tiptap (ADR 0007).
function Host({ html }: { html: string }) {
  const host = useRef<HTMLDivElement>(null)
  return (
    <div ref={host}>
      <Outline host={host} version={0} />
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
}

const ticks = (c: HTMLElement) => [...c.querySelectorAll<HTMLButtonElement>("[data-outline-tick]")]
const headings = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("h1, h2, h3, h4")]

const DOC = "<h1>Uno</h1><p>texto</p><h2>Dos</h2><p>texto</p><h2>Tres</h2>"

test("un tick por heading", async () => {
  const { container } = render(<Host html={DOC} />)

  await waitFor(() => expect(ticks(container)).toHaveLength(3))
})

test("h3 entra al rail", async () => {
  const { container } = render(<Host html="<h1>Uno</h1><h3>Sub</h3><h2>Dos</h2><h3>Sub</h3>" />)

  await waitFor(() => expect(ticks(container)).toHaveLength(4))
})

test("sin 2 h1/h2, cae a todos los niveles", async () => {
  const { container } = render(<Host html="<h3>Uno</h3><p>x</p><h4>Dos</h4><h3>Tres</h3>" />)

  await waitFor(() => expect(ticks(container)).toHaveLength(3))
})

test("con menos de 2 headings no renderiza nada", async () => {
  const { container } = render(<Host html="<h1>Solo uno</h1><p>texto</p>" />)

  // Pasado el debounce del rescaneo: sigue sin haber rail.
  await act(() => new Promise((r) => setTimeout(r, 400)))
  expect(ticks(container)).toHaveLength(0)
})

test("click en un tick scrollea a su heading", async () => {
  const { container } = render(<Host html={DOC} />)
  await waitFor(() => expect(ticks(container)).toHaveLength(3))

  const target = headings(container)[1]
  target.scrollIntoView = vi.fn()
  fireEvent.click(ticks(container)[1])

  expect(target.scrollIntoView).toHaveBeenCalled()
})

test("el activo es el último heading que reportó el IntersectionObserver", async () => {
  const { container } = render(<Host html={DOC} />)
  await waitFor(() => expect(ticks(container)).toHaveLength(3))

  act(() => intersectionCallback?.([{ target: headings(container)[1], isIntersecting: true }]))
  expect(ticks(container)[1]).toHaveAttribute("aria-current", "true")
  expect(ticks(container)[0]).not.toHaveAttribute("aria-current")

  // Sale de la banda de arriba y no entra ninguno: el activo se queda donde estaba.
  act(() => intersectionCallback?.([{ target: headings(container)[1], isIntersecting: false }]))
  expect(ticks(container)[1]).toHaveAttribute("aria-current", "true")
})

test("insertar un heading antes del activo no mueve el foco ni el indicador a otro heading", async () => {
  const host = { current: document.createElement("div") }
  host.current.innerHTML = DOC
  const { container, rerender } = render(<Outline host={host} version={0} />)
  const target = headings(host.current)[1]
  act(() => intersectionCallback?.([{ target, isIntersecting: true }]))
  ticks(container)[1].focus()

  host.current.insertAdjacentHTML("afterbegin", "<h2>Nuevo</h2>")
  rerender(<Outline host={host} version={1} />)

  await waitFor(() => expect(ticks(container)).toHaveLength(4))
  const dos = ticks(container).find((tick) => tick.getAttribute("aria-label") === "Dos")
  expect(dos).toHaveFocus()
  expect(dos).toHaveAttribute("aria-current", "true")
})
