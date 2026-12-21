import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { toast } from "sonner"
import type { EditorView } from "@tiptap/pm/view"
import { Editor } from "@/core/components/editor"
import type { TiptapDoc } from "@/core/types/database"

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), promise: vi.fn() } }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.mocked(toast.error).mockClear()
  vi.mocked(toast.success).mockClear()
})

// Helper para swipe que evita el bug de react-remove-scroll en jsdom (touches vacío -> getTouchXY)
// Dispara eventos nativos con touches/changedTouches definidas vía defineProperty.
function dispatchSwipe(el: Element, startX: number, endX: number) {
  const start = new Event("touchstart", { bubbles: true })
  Object.defineProperty(start, "touches", { value: [{ clientX: startX }] })
  fireEvent(el, start)
  const end = new Event("touchend", { bubbles: true })
  Object.defineProperty(end, "touches", { value: [] })
  Object.defineProperty(end, "changedTouches", { value: [{ clientX: endX }] })
  fireEvent(el, end)
}

const docTwoImages: TiptapDoc = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "intro" }] },
    { type: "image", attrs: { src: "https://example.com/a.png", alt: "A" } },
    { type: "paragraph", content: [{ type: "text", text: "medio" }] },
    { type: "image", attrs: { src: "https://example.com/b.png", alt: "B" } },
  ],
} as unknown as TiptapDoc

const docThreeImages: TiptapDoc = {
  type: "doc",
  content: [
    { type: "image", attrs: { src: "https://example.com/a.png", alt: "A" } },
    {
      type: "blockquote",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "cita" }] },
        { type: "image", attrs: { src: "https://example.com/b.png" } },
      ],
    },
    { type: "image", attrs: { src: "https://example.com/c.png", alt: "C" } },
  ],
} as unknown as TiptapDoc

const docOneImage: TiptapDoc = {
  type: "doc",
  content: [{ type: "image", attrs: { src: "https://example.com/only.png", alt: "Solo" } }],
} as unknown as TiptapDoc

const docNoImages: TiptapDoc = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "sin imagen" }] }],
} as TiptapDoc

async function getImgs(container: HTMLElement): Promise<NodeListOf<HTMLImageElement>> {
  await waitFor(() => {
    const imgs = container.querySelectorAll<HTMLImageElement>(".ProseMirror img")
    expect(imgs.length).toBeGreaterThan(0)
  })
  return container.querySelectorAll<HTMLImageElement>(".ProseMirror img")
}

async function openLightboxOn(doc: TiptapDoc, index = 0) {
  const rendered = render(<Editor content={doc} />)
  const imgs = await getImgs(rendered.container)
  fireEvent.click(imgs[index])
  await waitFor(() =>
    expect(document.querySelector('[data-slot="lightbox-content"]')).toBeInTheDocument(),
  )
  return rendered
}

// jsdom no carga imágenes: simula naturalWidth/Height y dispara load.
function loadLightboxImg(w = 570, h = 300) {
  const img = document.querySelector<HTMLImageElement>('[data-slot="lightbox-content"] img')!
  Object.defineProperty(img, "naturalWidth", { value: w, configurable: true })
  Object.defineProperty(img, "naturalHeight", { value: h, configurable: true })
  fireEvent.load(img)
  return img
}

function mockImgRect(img: HTMLImageElement, width: number, height: number) {
  vi.spyOn(img, "getBoundingClientRect").mockReturnValue({
    width,
    height,
    top: 0,
    left: 0,
    right: width,
    bottom: height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as unknown as DOMRect)
}

// ── Apertura, navegación y cierre del lightbox sobre Editor real ─────────────

test("click en imagen abre un único lightbox con esa imagen e índice", async () => {
  const { container } = render(<Editor content={docTwoImages} />)
  const imgs = await getImgs(container)
  expect(imgs).toHaveLength(2)

  fireEvent.click(imgs[0])

  await waitFor(() =>
    expect(document.querySelectorAll('[data-slot="lightbox-content"]')).toHaveLength(1),
  )
  expect(document.querySelector('[data-slot="lightbox-content"] img')).toHaveAttribute(
    "src",
    "https://example.com/a.png",
  )
  expect(screen.getByText("1 / 2")).toBeInTheDocument()
})

test("click en segunda imagen (incluso anidada en blockquote) abre en el índice correcto", async () => {
  await openLightboxOn(docThreeImages, 1)
  expect(document.querySelector('[data-slot="lightbox-content"] img')).toHaveAttribute(
    "src",
    "https://example.com/b.png",
  )
  expect(screen.getByText("2 / 3")).toBeInTheDocument()
})

test("→ navega a la siguiente, ← vuelve, wrap circular", async () => {
  await openLightboxOn(docTwoImages, 0)

  fireEvent.keyDown(window, { key: "ArrowRight" })
  await waitFor(() =>
    expect(document.querySelector('[data-slot="lightbox-content"] img')).toHaveAttribute(
      "src",
      "https://example.com/b.png",
    ),
  )
  expect(screen.getByText("2 / 2")).toBeInTheDocument()

  fireEvent.keyDown(window, { key: "ArrowRight" })
  await waitFor(() =>
    expect(document.querySelector('[data-slot="lightbox-content"] img')).toHaveAttribute(
      "src",
      "https://example.com/a.png",
    ),
  )
  expect(screen.getByText("1 / 2")).toBeInTheDocument()

  fireEvent.keyDown(window, { key: "ArrowLeft" })
  await waitFor(() =>
    expect(document.querySelector('[data-slot="lightbox-content"] img')).toHaveAttribute(
      "src",
      "https://example.com/b.png",
    ),
  )
})

test("1–8 saltan a la imagen N (ignora N > count) y 9 va a la última", async () => {
  await openLightboxOn(docThreeImages, 0)

  fireEvent.keyDown(window, { key: "3" })
  await waitFor(() => expect(screen.getByText("3 / 3")).toBeInTheDocument())

  fireEvent.keyDown(window, { key: "4" })
  expect(screen.getByText("3 / 3")).toBeInTheDocument()

  fireEvent.keyDown(window, { key: "1" })
  await waitFor(() => expect(screen.getByText("1 / 3")).toBeInTheDocument())

  fireEvent.keyDown(window, { key: "9" })
  await waitFor(() => expect(screen.getByText("3 / 3")).toBeInTheDocument())
})

test("botones prev/next y swipe (>40px) navegan; delta <40px no cambia", async () => {
  await openLightboxOn(docTwoImages, 0)

  fireEvent.click(screen.getByLabelText("Imagen siguiente"))
  await waitFor(() => expect(screen.getByText("2 / 2")).toBeInTheDocument())

  fireEvent.click(screen.getByLabelText("Imagen anterior"))
  await waitFor(() => expect(screen.getByText("1 / 2")).toBeInTheDocument())

  const content = document.querySelector('[data-slot="lightbox-content"]')!
  dispatchSwipe(content, 100, 80)
  expect(screen.getByText("1 / 2")).toBeInTheDocument()

  dispatchSwipe(content, 200, 50)
  await waitFor(() => expect(screen.getByText("2 / 2")).toBeInTheDocument())

  dispatchSwipe(content, 40, 120)
  await waitFor(() => expect(screen.getByText("1 / 2")).toBeInTheDocument())
})

test("Esc y click en backdrop cierran el lightbox", async () => {
  const { container } = await openLightboxOn(docOneImage, 0)

  fireEvent.keyDown(window, { key: "Escape" })
  await waitFor(() =>
    expect(document.querySelector('[data-slot="lightbox-content"]')).not.toBeInTheDocument(),
  )

  const imgs = await getImgs(container)
  fireEvent.click(imgs[0])
  await waitFor(() =>
    expect(document.querySelector('[data-slot="lightbox-content"]')).toBeInTheDocument(),
  )

  fireEvent.click(document.querySelector('[data-slot="lightbox-overlay"]')!)
  await waitFor(() =>
    expect(document.querySelector('[data-slot="lightbox-content"]')).not.toBeInTheDocument(),
  )
})

test("con 1 imagen sin navegación no muestra botones ni índice; muestra alt", async () => {
  await openLightboxOn(docOneImage, 0)
  expect(screen.queryByText(/\/ 1/)).not.toBeInTheDocument()
  expect(screen.queryByLabelText("Imagen siguiente")).not.toBeInTheDocument()
  expect(screen.queryByLabelText("Imagen anterior")).not.toBeInTheDocument()
  expect(screen.getByText("Solo")).toBeInTheDocument()
})

test("doc sin imágenes no abre lightbox", async () => {
  const { container } = render(<Editor content={docNoImages} />)
  await waitFor(() =>
    expect(container.querySelector<HTMLElement>(".ProseMirror")).toBeInTheDocument(),
  )
  expect(document.querySelector('[data-slot="lightbox-content"]')).not.toBeInTheDocument()
})

test("imagen rota en lightbox muestra alt o placeholder genérico", async () => {
  await openLightboxOn(docThreeImages, 0)
  const imgA = document.querySelector<HTMLImageElement>('[data-slot="lightbox-content"] img')!
  fireEvent.error(imgA)
  expect(screen.getByText("A")).toBeInTheDocument()

  // Pasar a imagen sin alt y romperla también
  fireEvent.keyDown(window, { key: "ArrowRight" })
  await waitFor(() => expect(screen.getByText("2 / 3")).toBeInTheDocument())
  const imgB = document.querySelector<HTMLImageElement>('[data-slot="lightbox-content"] img')!
  fireEvent.error(imgB)
  expect(screen.getByText("Imagen no disponible")).toBeInTheDocument()
})

test("Editor no toca el doc: onChange no dispara al abrir lightbox", async () => {
  const onChange = vi.fn()
  const { container } = render(<Editor content={docTwoImages} onChange={onChange} />)
  const imgs = await getImgs(container)
  onChange.mockClear()
  fireEvent.click(imgs[0])
  await waitFor(() =>
    expect(document.querySelector('[data-slot="lightbox-content"]')).toBeInTheDocument(),
  )
  expect(onChange).not.toHaveBeenCalled()
})

// ── Zoom, descarga y copia a través de la interfaz del lightbox ──────────────

test("Z alterna fit ↔ 100%, +/0 ajustan, click en imagen alterna y cambiar imagen resetea zoom", async () => {
  await openLightboxOn(docTwoImages, 0)
  const img = loadLightboxImg()
  // jsdom innerWidth 1024 → fit = min(921/570, 576/300, 2) ≈ 162%
  expect(screen.getByText("162%")).toBeInTheDocument()

  fireEvent.keyDown(window, { key: "z" })
  expect(screen.getByText("100%")).toBeInTheDocument()
  fireEvent.keyDown(window, { key: "+" })
  expect(screen.getByText("125%")).toBeInTheDocument()
  fireEvent.keyDown(window, { key: "0" })
  expect(screen.getByText("162%")).toBeInTheDocument()

  fireEvent.click(img)
  expect(screen.getByText("100%")).toBeInTheDocument()

  // Al cambiar de imagen el zoom vuelve a fit
  fireEvent.keyDown(window, { key: "ArrowRight" })
  await waitFor(() => expect(screen.getByText("2 / 2")).toBeInTheDocument())
  loadLightboxImg()
  expect(screen.getByText("162%")).toBeInTheDocument()
})

test("D descarga con blob URL y revoca; si fetch falla muestra toast de error", async () => {
  const blob = new Blob(["x"], { type: "image/jpeg" })
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce({ ok: true, blob: async () => blob }))
  URL.createObjectURL = vi.fn(() => "blob:fake")
  URL.revokeObjectURL = vi.fn()
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})

  await openLightboxOn(docOneImage, 0)

  vi.useFakeTimers()
  fireEvent.keyDown(window, { key: "d" })
  await vi.waitFor(() => expect(click).toHaveBeenCalled())
  expect(URL.revokeObjectURL).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1000)
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:fake")
  vi.useRealTimers()

  // Fallo HTTP → toast de error
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce({ ok: false, status: 404 }))
  fireEvent.keyDown(window, { key: "d" })
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo descargar la imagen"))
})

test("C copia PNG vía ClipboardItem y muestra toast; cmd+C no se intercepta", async () => {
  const png = new Blob(["x"], { type: "image/png" })
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, blob: async () => png }))
  const items: Record<string, unknown>[] = []
  vi.stubGlobal(
    "ClipboardItem",
    vi.fn(function (d: Record<string, unknown>) {
      items.push(d)
    }),
  )
  const write = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, "clipboard", { value: { write }, configurable: true })

  await openLightboxOn(docOneImage, 0)

  fireEvent.keyDown(window, { key: "c", metaKey: true })
  expect(write).not.toHaveBeenCalled()

  fireEvent.keyDown(window, { key: "c" })
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Imagen copiada"))
  expect(write).toHaveBeenCalledOnce()
  expect(items[0]["image/png"]).toBeInstanceOf(Promise)
  await expect(items[0]["image/png"]).resolves.toBe(png)
})

test("dos instancias de Editor no filtran estado de lightbox en la precedencia de Escape", async () => {
  const { container } = render(
    <div>
      <Editor content={docOneImage} label="Editor 1" />
      <Editor content={docNoImages} label="Editor 2" />
    </div>,
  )
  const imgs = await getImgs(container)
  const editors = container.querySelectorAll<HTMLElement>(".ProseMirror")
  expect(editors).toHaveLength(2)

  // Abrir lightbox en Editor 1
  fireEvent.click(imgs[0])
  await waitFor(() =>
    expect(
      document.querySelector('[data-slot="lightbox-content"][data-state="open"]'),
    ).toBeInTheDocument(),
  )

  // Esc cierra solo el lightbox
  fireEvent.keyDown(window, { key: "Escape" })
  await waitFor(() =>
    expect(document.querySelector('[data-slot="lightbox-content"]')).not.toBeInTheDocument(),
  )

  // Con lightbox cerrado, Esc sobre Editor 2 desenfoca Editor 2 normalmente
  editors[1].focus()
  expect(document.activeElement).toBe(editors[1])
  fireEvent.keyDown(editors[1], { key: "Escape" })
  expect(document.activeElement).not.toBe(editors[1])
})

// ── NodeView: carga, skeleton y drag-resize sobre Editor real ────────────────

test("ImageView vuelve al skeleton al cambiar src tras cargar o fallar", async () => {
  const { container } = render(<Editor content={docOneImage} />)
  const imgs = await getImgs(container)
  const pm = container.querySelector<HTMLElement>(".ProseMirror")!
  const view = (pm as HTMLElement & { editor: { view: EditorView } }).editor.view

  fireEvent.load(imgs[0])
  expect(container.querySelector('[data-testid="image-skeleton"]')).toBeNull()

  // Cambiar el atributo src del nodo imagen en el documento
  view.dispatch(view.state.tr.setNodeMarkup(0, undefined, { src: "https://example.com/other.png" }))
  await waitFor(() =>
    expect(container.querySelector('[data-testid="image-skeleton"]')).toBeInTheDocument(),
  )

  fireEvent.error(container.querySelector(".ProseMirror img")!)
  expect(container.querySelector('[data-testid="image-skeleton"]')).toBeNull()

  view.dispatch(view.state.tr.setNodeMarkup(0, undefined, { src: "https://example.com/third.png" }))
  await waitFor(() =>
    expect(container.querySelector('[data-testid="image-skeleton"]')).toBeInTheDocument(),
  )
})

test("handles tienen cursor ew-resize y están inset del borde", async () => {
  const { container } = render(<Editor content={docOneImage} />)
  await getImgs(container)
  const left = container.querySelector<HTMLElement>('[data-resize-handle="left"]')!
  const right = container.querySelector<HTMLElement>('[data-resize-handle="right"]')!
  expect(left.className).toMatch(/before:-inset-x-2/)
  expect(right.className).toMatch(/before:-inset-x-2/)
  expect(left.className).toMatch(/cursor-ew-resize/)
  expect(right.className).toMatch(/cursor-ew-resize/)
  expect(left.className).toMatch(/w-\[3px\]/)
  expect(left.className).toMatch(/h-12/)
  expect(left.className).toMatch(/left-2/)
  expect(right.className).toMatch(/right-2/)
  expect(left.className).toMatch(/pointer-events-auto/)
  expect(left.className).not.toMatch(/flex/)
})

test("drag handle derecha/izquierda actualiza width y re-escala height proporcionalmente", async () => {
  const onChange = vi.fn()
  const docWithDims = {
    type: "doc",
    content: [
      {
        type: "image",
        attrs: { src: "https://example.com/sized.png", alt: "Sized", width: 300, height: 200 },
      },
    ],
  } as unknown as TiptapDoc
  const { container } = render(<Editor content={docWithDims} onChange={onChange} />)
  await getImgs(container)
  onChange.mockClear()

  const img = container.querySelector<HTMLImageElement>(".ProseMirror img")!
  mockImgRect(img, 300, 200)

  // Handle derecha: +75px mouse → +150px width (450) → height 300 (3:2)
  fireEvent.mouseDown(container.querySelector('[data-resize-handle="right"]')!, { clientX: 100 })
  fireEvent.mouseMove(window, { clientX: 175 })
  fireEvent.mouseUp(window)

  await waitFor(() => expect(onChange).toHaveBeenCalled())
  let lastDoc = onChange.mock.calls.at(-1)![0] as TiptapDoc
  let imageNode = (lastDoc.content as unknown[]).find(
    (n: unknown) => (n as { type: string }).type === "image",
  ) as { attrs: { width: number; height: number } }
  expect(imageNode.attrs.width).toBe(450)
  expect(imageNode.attrs.height).toBe(300)

  // Handle izquierda: -25px mouse → +50px width (500)
  onChange.mockClear()
  mockImgRect(img, 450, 300)
  fireEvent.mouseDown(container.querySelector('[data-resize-handle="left"]')!, { clientX: 200 })
  fireEvent.mouseMove(window, { clientX: 175 })
  fireEvent.mouseUp(window)

  await waitFor(() => expect(onChange).toHaveBeenCalled())
  lastDoc = onChange.mock.calls.at(-1)![0] as TiptapDoc
  imageNode = (lastDoc.content as unknown[]).find(
    (n: unknown) => (n as { type: string }).type === "image",
  ) as { attrs: { width: number; height: number } }
  expect(imageNode.attrs.width).toBe(500)
})

test("drag arranca del ancho renderizado, no del width guardado (sin zona muerta)", async () => {
  const onChange = vi.fn()
  const doc = {
    type: "doc",
    content: [
      {
        type: "image",
        attrs: { src: "https://example.com/big.png", alt: "Grande", width: 1920, height: 1080 },
      },
    ],
  } as unknown as TiptapDoc
  const { container } = render(<Editor content={doc} onChange={onChange} />)
  await getImgs(container)
  onChange.mockClear()

  const img = container.querySelector<HTMLImageElement>(".ProseMirror img")!
  mockImgRect(img, 300, 169)

  fireEvent.mouseDown(container.querySelector('[data-resize-handle="right"]')!, { clientX: 100 })
  fireEvent.mouseMove(window, { clientX: 90 })
  fireEvent.mouseUp(window)

  await waitFor(() => expect(onChange).toHaveBeenCalled())
  const lastDoc = onChange.mock.calls.at(-1)![0] as TiptapDoc
  const imageNode = (lastDoc.content as unknown[]).find(
    (n: unknown) => (n as { type: string }).type === "image",
  ) as { attrs: { width: number } }
  expect(imageNode.attrs.width).toBe(280)
})

test("overlay con cursor ew-resize mientras se arrastra y se va al soltar", async () => {
  const { container } = render(<Editor content={docOneImage} />)
  await getImgs(container)
  const handle = container.querySelector<HTMLElement>('[data-resize-handle="right"]')!
  const img = container.querySelector<HTMLImageElement>(".ProseMirror img")!
  mockImgRect(img, 300, 200)

  fireEvent.mouseDown(handle, { clientX: 100 })
  const overlay = document.querySelector<HTMLElement>("[data-resize-overlay]")!
  expect(overlay.style.cursor).toBe("ew-resize")
  expect(overlay.style.pointerEvents).toBe("auto")
  await waitFor(() => expect(handle.className).toMatch(/(^| )opacity-100/))
  fireEvent.mouseUp(window)
  expect(document.querySelector("[data-resize-overlay]")).toBeNull()
})
