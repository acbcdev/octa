import { render, renderHook } from "@testing-library/react"
import {
  closeAllOverlays,
  closeTopOverlay,
  registerOverlay,
  useOverlayBackHandler,
} from "@/core/lib/overlay-stack"

afterEach(() => {
  closeAllOverlays()
})

test("closeTopOverlay cierra en orden LIFO y devuelve false cuando la pila está vacía", () => {
  const closed: string[] = []
  registerOverlay(() => closed.push("first"))
  registerOverlay(() => closed.push("second"))

  expect(closeTopOverlay()).toBe(true)
  expect(closed).toEqual(["second"])

  expect(closeTopOverlay()).toBe(true)
  expect(closed).toEqual(["second", "first"])

  expect(closeTopOverlay()).toBe(false)
})

test("desregistrar un overlay del medio mantiene el orden LIFO del resto", () => {
  const closed: string[] = []
  registerOverlay(() => closed.push("first"))
  const unsubMiddle = registerOverlay(() => closed.push("middle"))
  registerOverlay(() => closed.push("top"))

  unsubMiddle()

  expect(closeTopOverlay()).toBe(true)
  expect(closeTopOverlay()).toBe(true)
  expect(closeTopOverlay()).toBe(false)
  expect(closed).toEqual(["top", "first"])
})

test("closeAllOverlays cierra todos los overlays registrados de arriba hacia abajo", () => {
  const closed: string[] = []
  registerOverlay(() => closed.push("a"))
  registerOverlay(() => closed.push("b"))
  registerOverlay(() => closed.push("c"))

  closeAllOverlays()

  expect(closed).toEqual(["c", "b", "a"])
  expect(closeTopOverlay()).toBe(false)
})

test("useOverlayBackHandler registra al abrir, desregistra al cerrar y usa siempre el callback más reciente", () => {
  const firstClose = vi.fn()
  const secondClose = vi.fn()

  const { rerender, unmount } = renderHook(
    ({ open, onClose }) => useOverlayBackHandler(open, onClose),
    { initialProps: { open: false, onClose: firstClose } },
  )

  expect(closeTopOverlay()).toBe(false)

  rerender({ open: true, onClose: firstClose })
  rerender({ open: true, onClose: secondClose })

  expect(closeTopOverlay()).toBe(true)
  expect(firstClose).not.toHaveBeenCalled()
  expect(secondClose).toHaveBeenCalledTimes(1)

  rerender({ open: false, onClose: secondClose })
  expect(closeTopOverlay()).toBe(false)

  rerender({ open: true, onClose: secondClose })
  unmount()
  expect(closeTopOverlay()).toBe(false)
})

test("dos componentes con el mismo callback se registran y cierran independientemente", () => {
  const onClose = vi.fn()
  function Dummy({ open }: { open: boolean }) {
    useOverlayBackHandler(open, onClose)
    return null
  }

  const { rerender } = render(
    <>
      <Dummy open />
      <Dummy open />
    </>,
  )

  rerender(
    <>
      <Dummy open={false} />
      <Dummy open />
    </>,
  )

  expect(closeTopOverlay()).toBe(true)
  expect(onClose).toHaveBeenCalledTimes(1)
  expect(closeTopOverlay()).toBe(false)
})
