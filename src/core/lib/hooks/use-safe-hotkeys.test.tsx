import { fireEvent, render, waitFor } from "@testing-library/react"
import { isOverlayOpen, useSafeHotkeys } from "@/core/lib/hooks/use-safe-hotkeys"

function HotkeyConsumer({ keys, onTrigger }: { keys: string; onTrigger: () => void }) {
  useSafeHotkeys(keys, onTrigger)
  return null
}

test("múltiples useSafeHotkeys comparten un solo MutationObserver y lo desconectan al desmontar el último", () => {
  const observe = vi.fn()
  const disconnect = vi.fn()
  const RealMO = globalThis.MutationObserver

  class SpyMutationObserver {
    private inner: MutationObserver
    constructor(cb: MutationCallback) {
      this.inner = new RealMO(cb)
    }
    observe(target: Node, options?: MutationObserverInit) {
      observe(target, options)
      this.inner.observe(target, options)
    }
    disconnect() {
      disconnect()
      this.inner.disconnect()
    }
    takeRecords() {
      return this.inner.takeRecords()
    }
  }

  vi.stubGlobal("MutationObserver", SpyMutationObserver)
  try {
    const a = render(<HotkeyConsumer keys="a" onTrigger={() => {}} />)
    const b = render(<HotkeyConsumer keys="b" onTrigger={() => {}} />)
    const c = render(<HotkeyConsumer keys="c" onTrigger={() => {}} />)

    expect(observe).toHaveBeenCalledTimes(1)
    expect(disconnect).toHaveBeenCalledTimes(0)

    a.unmount()
    b.unmount()
    expect(disconnect).toHaveBeenCalledTimes(0)

    c.unmount()
    expect(disconnect).toHaveBeenCalledTimes(1)

    // Re-montar vuelve a enganchar perezosamente
    const d = render(<HotkeyConsumer keys="d" onTrigger={() => {}} />)
    expect(observe).toHaveBeenCalledTimes(2)
    d.unmount()
    expect(disconnect).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
  }
})

test("useSafeHotkeys bloquea atajos mientras hay un dialog abierto y los reactiva al cerrarlo", async () => {
  const onA = vi.fn()
  const onB = vi.fn()
  render(
    <>
      <HotkeyConsumer keys="a" onTrigger={onA} />
      <HotkeyConsumer keys="b" onTrigger={onB} />
    </>,
  )

  fireEvent.keyDown(document.body, { key: "a", code: "KeyA" })
  expect(onA).toHaveBeenCalledTimes(1)

  const dialog = document.createElement("div")
  dialog.setAttribute("role", "dialog")
  dialog.setAttribute("data-state", "open")
  document.body.appendChild(dialog)

  await waitFor(() => {
    onA.mockClear()
    onB.mockClear()
    fireEvent.keyDown(document.body, { key: "a", code: "KeyA" })
    fireEvent.keyDown(document.body, { key: "b", code: "KeyB" })
    expect(onA).not.toHaveBeenCalled()
    expect(onB).not.toHaveBeenCalled()
  })

  dialog.remove()

  await waitFor(() => {
    fireEvent.keyDown(document.body, { key: "b", code: "KeyB" })
    expect(onB).toHaveBeenCalledTimes(1)
  })
})

test("isOverlayOpen detecta dialogs abiertos y foco en contenedores bloqueantes", () => {
  expect(isOverlayOpen()).toBe(false)

  const dialog = document.createElement("div")
  dialog.setAttribute("role", "dialog")
  dialog.setAttribute("data-state", "open")
  document.body.appendChild(dialog)
  expect(isOverlayOpen()).toBe(true)
  dialog.remove()
  expect(isOverlayOpen()).toBe(false)

  const block = document.createElement("div")
  block.setAttribute("data-hotkeys-block", "")
  const btn = document.createElement("button")
  block.appendChild(btn)
  document.body.appendChild(block)
  btn.focus()
  expect(isOverlayOpen()).toBe(true)
  btn.blur()
  block.remove()
  expect(isOverlayOpen()).toBe(false)
})
