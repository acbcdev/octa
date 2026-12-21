import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { TextSelection } from "@tiptap/pm/state"
import { undo } from "@tiptap/pm/history"
import { StreamedMock } from "@/agent/streamed-mock"
import type { EditorView } from "@tiptap/pm/view"
import { Editor } from "@/core/components/editor"
import { blockLabel } from "@/core/components/blocks/block-menu"
import type { TiptapDoc } from "@/core/types/database"
import { AgentUiContext, noopAgentUi } from "@/agent/agent-ui"

// Contrato de bloques (.scratch/editor-notion-ux/spec.md, historia 6 / issue 05, v2):
// - Handle + ⋮⋮ en el margen izquierdo del bloque hovered, todos los niveles.
// - + inserta párrafo vacío debajo y enfoca; sin menú propio.
// - ⋮⋮ click = SOLO menú (no toca la selección); Shift+click selecciona/extiende el
//   node-range (única fuente de selección de bloque).
// - Menú: header tipo · Convertir a ▸ (Párrafo, H1-3, Lista, To-do, Cita, Código) · Duplicar ⌘D ·
//   Copiar (md) · Eliminar Del · Preguntar a la IA (disabled, sin backend).
// - Drag reordena; durante el drag aparece la línea guía de 2px.
// - El asa también aparece con el cursor en el gutter a la altura del bloque (mapeo por Y,
//   detección de zona propia — sin mousemove sintético).

// Modelo mockeado: el Proveedor se siembra en localStorage; createModel devuelve el mock (sin red).
// `reply` = el markdown que devuelve el modelo.
const mock = vi.hoisted(() => ({ reply: "Dos corto", fail: false, sent: "" }))
vi.mock("@/core/agent/provider", async (orig) => ({
  ...(await orig<object>()),
  createModel: async () =>
    new StreamedMock({
      doGenerate: async (opts) => {
        mock.sent = JSON.stringify(opts.prompt)
        if (mock.fail) throw new Error("Failed to fetch")
        return {
          content: [{ type: "text", text: mock.reply }],
          finishReason: { unified: "stop", raw: "stop" },
          usage: {
            inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 1, text: 1, reasoning: 0 },
          },
          warnings: [],
        }
      },
    }),
}))

beforeEach(() => {
  mock.reply = "Dos corto"
  mock.fail = false
  localStorage.setItem(
    "bita-agent-provider",
    JSON.stringify({
      providers: [
        {
          id: "p",
          kind: "anthropic",
          name: "A",
          apiKey: "k",
          models: [{ id: "m", visible: true }],
        },
      ],
      active: { providerId: "p", modelId: "m" },
    }),
  )
})
afterEach(() => {
  localStorage.clear()
  mock.reply = "Dos corto"
  mock.fail = false
})

beforeAll(() => {
  document.elementFromPoint = () => null
})

const para = (text: string) => ({
  type: "paragraph",
  content: text ? [{ type: "text", text }] : undefined,
})

const ask = vi.fn()
async function setup(initial?: TiptapDoc, openSettings = () => {}) {
  const onChange = vi.fn()
  const { container } = render(
    <AgentUiContext.Provider value={{ ...noopAgentUi, openSettings, ask }}>
      <Editor
        content={
          initial ??
          ({
            type: "doc",
            content: [para("Uno"), para("Dos"), para("Tres")],
          } as TiptapDoc)
        }
        onChange={onChange}
      />
    </AgentUiContext.Provider>,
  )
  const pm = await waitFor(() => container.querySelector<HTMLElement>(".ProseMirror")!)
  const view = (pm as HTMLElement & { editor: { view: EditorView } }).editor.view
  return { container, view, onChange }
}

type DocJSON = {
  content?: Array<{
    type: string
    attrs?: { level?: number }
    content?: Array<{ text?: string }>
  }>
}

// Último doc reportado por onChange (los disparos de menú/drag caen en ticks).
const lastDoc = (onChange: ReturnType<typeof vi.fn>): DocJSON => onChange.mock.lastCall?.[0]
const docTexts = (onChange: ReturnType<typeof vi.fn>) =>
  (lastDoc(onChange).content ?? []).map((n) => n.content?.[0]?.text ?? "")

// Las transacciones del editor caen en el siguiente tick: settle entre disparos.
const settle = () => new Promise((r) => setTimeout(r, 30))

// El wrapper del handle lo crea el plugin (div.block-drag-handle en tiptap-host): el
// "aparecer" es visibility. En jsdom hay que darle rects a los bloques para que el
// plugin pueda resolver el hover (clampToContent lee layout).
const handleRoot = () =>
  screen.getByTestId("block-handle").closest(".block-drag-handle") as HTMLElement
const hidden = () => expect(handleRoot().style.visibility).toBe("hidden")
const visible = () => expect(handleRoot().style.visibility).toBe("")

const posOf = (view: EditorView, text: string) => {
  const el = [...view.dom.querySelectorAll("p, h1, h2, h3, summary, pre")].find(
    (p) => p.textContent === text,
  )!
  return view.posAtDOM(el, 0)
}

// `outer`: selector del contenedor (blockquote, li). Los textblocks se alejan del cursor para
// que el handle caiga en el contenedor y no en su párrafo.
async function hoverBlock(view: EditorView, text: string, outer?: string) {
  const pos = posOf(view, text)
  vi.spyOn(view, "posAtCoords").mockReturnValue({
    pos: pos + 1,
    inside: outer ? view.state.doc.resolve(pos).before() - 1 : -1,
  })
  for (const el of view.dom.querySelectorAll(
    "p, h1, h2, h3, summary, pre, blockquote, ul, ol, li",
  )) {
    const far = outer && !el.matches(outer) && el.tagName === "P"
    vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
      top: far ? 900 : 0,
      bottom: far ? 924 : 24,
      left: outer && ["UL", "OL"].includes(el.tagName) ? 5000 : 0,
      right: outer && ["UL", "OL"].includes(el.tagName) ? 5100 : 100,
      width: 100,
      height: 24,
    } as DOMRect)
  }
  fireEvent.mouseMove(view.dom, { clientX: 100, clientY: 100 })
  // El plugin resuelve el hover en un rAF: esperar el tick para que onNodeChange corra
  // (visible() puede ser ya true del hover anterior).
  await new Promise((r) => setTimeout(r, 60))
  await waitFor(visible)
}

const dataTransfer = () =>
  ({
    clearData: vi.fn(),
    setDragImage: vi.fn(),
    setData: vi.fn(),
    getData: () => "",
  }) as unknown as DataTransfer

test("hover muestra + y ⋮⋮; al salir del editor se esconden", async () => {
  const { view } = await setup()
  hidden()
  await hoverBlock(view, "Dos")
  visible()
  fireEvent.mouseLeave(view.dom)
  await waitFor(hidden)
})

test("+ inserta un párrafo vacío debajo del bloque y enfoca", async () => {
  const { view, onChange } = await setup()
  await hoverBlock(view, "Dos")
  fireEvent.click(screen.getByTestId("block-add"))
  await waitFor(() => expect(docTexts(onChange)).toEqual(["Uno", "Dos", "", "Tres"]))
  // El cursor quedó dentro del párrafo nuevo.
  expect(view.state.selection.empty).toBe(true)
  expect(view.state.doc.resolve(view.state.selection.from).parent.type.name).toBe("paragraph")
  expect(view.state.doc.resolve(view.state.selection.from).parent.textContent).toBe("")
})

// Touch (glosario, Handle de bloque): el + además abre el Menú slash; el de desktop no (arriba).
test("+ de la barra touch inserta debajo y abre el Menú slash", async () => {
  const w = window.innerWidth
  window.innerWidth = 390
  try {
    const { container } = render(
      <Editor
        content={{ type: "doc", content: [para("Uno"), para("Dos")] } as TiptapDoc}
        touchBlocks
      />,
    )
    const pm = await waitFor(() => container.querySelector<HTMLElement>(".ProseMirror")!)
    const view = (pm as HTMLElement & { editor: { view: EditorView } }).editor.view
    pm.focus()
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2)))
    fireEvent.click(await screen.findByRole("button", { name: "Insertar bloque" }))
    await waitFor(() => expect(view.state.doc.child(1).textContent).toBe("/"))
    expect(view.state.doc.child(2).textContent).toBe("Dos")
  } finally {
    window.innerWidth = w
  }
})

test("barra touch: Borrar después de tipear borra el bloque del cursor", async () => {
  const w = window.innerWidth
  window.innerWidth = 390
  try {
    const { container } = render(
      <Editor
        content={{ type: "doc", content: [para("Uno"), para("Dos")] } as TiptapDoc}
        touchBlocks
      />,
    )
    const pm = await waitFor(() => container.querySelector<HTMLElement>(".ProseMirror")!)
    const view = (pm as HTMLElement & { editor: { view: EditorView } }).editor.view
    pm.focus()
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2)))
    await screen.findByRole("button", { name: "Borrar bloque" })
    view.dispatch(view.state.tr.insertText("x")) // tipear: el nodo del bloque cambia
    fireEvent.click(screen.getByRole("button", { name: "Borrar bloque" }))
    await waitFor(() => expect(view.state.doc.textContent).toBe("Dos"))
  } finally {
    window.innerWidth = w
  }
})

describe("menú del ⋮⋮", () => {
  // mousedown selecciona el bloque (node-range); Enter abre el menú (Radix keydown).
  const openMenu = async (view: EditorView, text: string, outer?: string) => {
    await hoverBlock(view, text, outer)
    if (!outer) fireEvent.mouseDown(screen.getByTestId("block-handle"))
    fireEvent.keyDown(screen.getByTestId("block-handle"), { key: "Enter" })
    return screen.findByRole("menu")
  }

  test("Convertir a ▸: Encabezado 1 transforma el bloque entero", async () => {
    const { view, onChange } = await setup()
    await openMenu(view, "Dos")

    fireEvent.click(await screen.findByRole("menuitem", { name: /Convertir a/ }))
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Encabezado 1/ }))
    await settle()
    await waitFor(() =>
      expect(lastDoc(onChange).content?.map((n) => n.type)).toEqual([
        "paragraph",
        "heading",
        "paragraph",
      ]),
    )
    expect(lastDoc(onChange).content?.[1]?.attrs?.level).toBe(1)
  })

  test("Convertir a ▸: Lista de tareas transforma el bloque entero", async () => {
    const { view, onChange } = await setup()
    await openMenu(view, "Tres")

    fireEvent.click(await screen.findByRole("menuitem", { name: /Convertir a/ }))
    fireEvent.click(await screen.findByRole("menuitem", { name: /Lista de tareas/ }))
    await settle()
    await waitFor(() => expect(lastDoc(onChange).content?.[2]?.type).toBe("taskList"))
  })

  test("Duplicar copia el bloque debajo (build propio)", async () => {
    const { view, onChange } = await setup()
    await openMenu(view, "Dos")
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Duplicar/ }))
    await settle()
    await waitFor(() => expect(docTexts(onChange)).toEqual(["Uno", "Dos", "Dos", "Tres"]))
  })

  test("Eliminar borra el bloque sin confirmación", async () => {
    const { view, onChange } = await setup()
    await openMenu(view, "Dos")
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Eliminar/ }))
    await settle()
    await waitFor(() => expect(docTexts(onChange)).toEqual(["Uno", "Tres"]))
  })

  test("header con el tipo del bloque", async () => {
    const { view } = await setup()
    const menu = await openMenu(view, "Dos")
    expect(menu.textContent).toContain("Texto normal")
  })

  // Modelo Notion: el ítem toma el nombre de su lista; un sub-bloque tiene el suyo propio.
  test("header: el ítem usa el nombre de su lista, el sub-bloque el propio", async () => {
    const { view } = await setup({
      type: "doc",
      content: [
        { type: "blockquote", content: [para("Citado"), para("Sub")] },
        { type: "bulletList", content: [{ type: "listItem", content: [para("Ítem")] }] },
      ],
    } as TiptapDoc)
    const at = (text: string, up = 0) => {
      const pos = view.state.doc.resolve(posOf(view, text)).before() - up
      return blockLabel(view.state.doc, { node: view.state.doc.nodeAt(pos)!, pos })
    }
    expect(at("Sub")).toBe("Texto normal")
    expect(at("Ítem", 1)).toBe("Lista con viñetas")
  })

  test("Copiar escribe el bloque como Markdown", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    const { view } = await setup({
      type: "doc",
      content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Dos" }] }],
    } as TiptapDoc)
    await openMenu(view, "Dos")
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Copiar/ }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("## Dos"))
  })

  describe("Habilidades", () => {
    const run = async (view: EditorView, text: string, skill: RegExp, outer?: string) => {
      view.dispatch(view.state.tr.setMeta("flush", true))
      await settle()
      await openMenu(view, text, outer)
      fireEvent.click(await screen.findByRole("menuitem", { name: /Habilidades/ }))
      fireEvent.click(await screen.findByRole("menuitem", { name: skill }))
    }

    test("habilitado en párrafo", async () => {
      const { view } = await setup()
      await openMenu(view, "Dos")
      const skills = await screen.findByRole("menuitem", { name: /Habilidades/ })
      expect(skills).not.toHaveAttribute("aria-disabled", "true")
    })

    test("Preguntar a la IA: pide abrir el Agente con el bloque como adjunto", async () => {
      const { view } = await setup()
      await openMenu(view, "Dos")
      fireEvent.click(await screen.findByRole("menuitem", { name: /Preguntar a la IA/ }))
      expect(ask).toHaveBeenCalledTimes(1)
      const [p] = ask.mock.calls[0]
      expect(p.label).toBe("Bloque: «Dos»")
      expect(p.attachment).toMatchObject({ kind: "text", tag: "bloque", body: "Dos" })
    })

    test("Explica: inserta una cita debajo y no toca el original", async () => {
      mock.reply = "Es un número."
      const { view } = await setup()
      await run(view, "Dos", /Explica/)
      fireEvent.click(await screen.findByRole("button", { name: /Insertar debajo/ }))
      await waitFor(() => expect(view.state.doc.childCount).toBe(4))
      expect(view.state.doc.child(1).textContent).toBe("Dos")
      expect(view.state.doc.child(2).type.name).toBe("blockquote")
      expect(view.state.doc.child(2).textContent).toBe("Es un número.")
    })

    test("Modificar formato: el markdown devuelto se vuelve bloques reales", async () => {
      mock.reply = "# Dos\n\n- a\n- b"
      const { view } = await setup()
      await run(view, "Dos", /Modificar formato/)
      await accept()
      await waitFor(() => expect(view.state.doc.child(1).type.name).toBe("heading"))
      expect(view.state.doc.child(2).type.name).toBe("bulletList")
    })

    test("Aceptar reemplaza el texto en un paso; ⌘Z lo restaura", async () => {
      const { view, onChange } = await setup()
      await run(view, "Dos", /Mejora la redacción/)
      await screen.findByText(/Trabajando/)
      // Propuesta abierta: el doc no cambió (nada que autosavear).
      expect(view.state.doc.child(1).textContent).toBe("Dos")
      expect(onChange).not.toHaveBeenCalled()

      fireEvent.click(await screen.findByRole("button", { name: /Aceptar/ }))
      await waitFor(() => expect(view.state.doc.child(1).textContent).toBe("Dos corto"))
      expect(view.state.doc.childCount).toBe(3)

      undo(view.state, view.dispatch)
      expect(view.state.doc.child(1).textContent).toBe("Dos")
    })

    test("Esc descarta y deja el documento idéntico", async () => {
      const { view } = await setup()
      const before = view.state.doc
      await run(view, "Dos", /Mejora la redacción/)
      await screen.findByRole("button", { name: /Aceptar/ })
      fireEvent.keyDown(window, { key: "Escape" })
      await waitFor(() => expect(screen.queryByRole("button", { name: /Aceptar/ })).toBeNull())
      expect(view.state.doc.eq(before)).toBe(true)
    })

    const accept = async () =>
      fireEvent.click(await screen.findByRole("button", { name: /Aceptar/ }))
    const item = (type: string, text: string, attrs?: object) => ({
      type,
      attrs,
      content: [para(text)],
    })
    const types = (view: EditorView) =>
      view.state.doc.child(0).content.content.map((n) => `${n.type.name}:${n.textContent}`)

    test("heading: viaja como markdown y conserva su nivel", async () => {
      mock.reply = "## Nuevo título"
      const { view } = await setup({
        type: "doc",
        content: [
          { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Viejo" }] },
        ],
      } as TiptapDoc)
      await run(view, "Viejo", /Mejora la redacción/)
      await accept()
      expect(mock.sent).toContain("## Viejo")
      await waitFor(() => expect(view.state.doc.child(0).textContent).toBe("Nuevo título"))
      expect(view.state.doc.child(0).attrs.level).toBe(2)
    })

    test("cita devuelve una cita", async () => {
      mock.reply = "> Citado"
      const { view } = await setup({
        type: "doc",
        content: [{ type: "blockquote", content: [para("Cita")] }],
      } as TiptapDoc)
      await run(view, "Cita", /Mejora la redacción/, "blockquote")
      await accept()
      await waitFor(() => expect(view.state.doc.child(0).textContent).toBe("Citado"))
      expect(view.state.doc.child(0).type.name).toBe("blockquote")
    })

    test("ítem + respuesta con dos puntos deja 2 ítems en la misma lista; ⌘Z de un paso", async () => {
      mock.reply = "- a\n- b"
      const { view } = await setup({
        type: "doc",
        content: [
          {
            type: "bulletList",
            content: [item("listItem", "x"), item("listItem", "y"), item("listItem", "z")],
          },
        ],
      } as TiptapDoc)
      await run(view, "y", /Mejora la redacción/, "li")
      await accept()
      await waitFor(() =>
        expect(types(view)).toEqual(["listItem:x", "listItem:a", "listItem:b", "listItem:z"]),
      )
      expect(view.state.doc.child(0).type.name).toBe("bulletList")
      undo(view.state, view.dispatch)
      expect(types(view)).toEqual(["listItem:x", "listItem:y", "listItem:z"])
    })

    test("ítem numerado viaja con su marcador y vuelve a la misma lista", async () => {
      mock.reply = "2. Plano"
      const { view } = await setup({
        type: "doc",
        content: [{ type: "orderedList", content: [item("listItem", "x"), item("listItem", "y")] }],
      } as TiptapDoc)
      await run(view, "y", /Mejora la redacción/, "li")
      await accept()
      await waitFor(() => expect(types(view)).toEqual(["listItem:x", "listItem:Plano"]))
      expect(view.state.doc.child(0).type.name).toBe("orderedList")
      expect(mock.sent).toContain("y")
    })

    test("ítem + respuesta sin lista: sale de la lista (quita estructura)", async () => {
      mock.reply = "## Título\n\nPlano"
      const { view } = await setup({
        type: "doc",
        content: [
          {
            type: "bulletList",
            content: [item("listItem", "x"), item("listItem", "y"), item("listItem", "z")],
          },
        ],
      } as TiptapDoc)
      await run(view, "y", /Modificar formato/, "li")
      await accept()
      await waitFor(() =>
        expect(view.state.doc.content.content.map((n) => n.type.name).slice(0, 4)).toEqual([
          "bulletList",
          "heading",
          "paragraph",
          "bulletList",
        ]),
      )
      expect(view.state.doc.child(2).textContent).toBe("Plano")
    })

    test("to-do sigue siendo to-do", async () => {
      mock.reply = "- [ ] a\n- [ ] b"
      const { view } = await setup({
        type: "doc",
        content: [
          {
            type: "taskList",
            content: [
              item("taskItem", "x", { checked: false }),
              item("taskItem", "y", { checked: true }),
            ],
          },
        ],
      } as TiptapDoc)
      await run(view, "y", /Mejora la redacción/, "li")
      await accept()
      await waitFor(() => expect(types(view)).toEqual(["taskItem:x", "taskItem:a", "taskItem:b"]))
      expect(view.state.doc.child(0).type.name).toBe("taskList")
    })

    // Multi-select por Mod+click en ⋮⋮ arma el set (sin abrir el menú).
    const selectBlocks = async (view: EditorView, texts: string[]) => {
      view.dispatch(view.state.tr.setMeta("flush", true))
      await settle()
      ;[...view.dom.querySelectorAll("p, h1, h2, h3")].forEach((el, i) =>
        vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
          top: i * 24,
          bottom: (i + 1) * 24,
          left: 0,
          right: 100,
          width: 100,
          height: 24,
        } as DOMRect),
      )
      for (const text of texts) {
        await hoverBlock(view, text)
        fireEvent.mouseDown(screen.getByTestId("block-handle"))
        fireEvent.click(screen.getByTestId("block-handle"), { metaKey: true })
      }
      await waitFor(() =>
        expect(view.dom.querySelectorAll(".ProseMirror-selectednoderange").length).toBe(
          texts.length,
        ),
      )
    }
    const openSel = async () => {
      fireEvent.keyDown(screen.getByTestId("block-handle"), { key: "Enter" })
      await screen.findByRole("menu")
    }
    const five = () =>
      ({
        type: "doc",
        content: ["Uno", "Dos", "Tres", "Cuatro"].map(para),
      }) as TiptapDoc
    const texts = (view: EditorView) => view.state.doc.content.content.map((n) => n.textContent)

    test("N bloques contiguos → una lista: fusiona estructura; preview renderizado; un solo ⌘Z", async () => {
      mock.reply = "- Uno\n- Dos"
      const { view } = await setup(five())
      await selectBlocks(view, ["Uno", "Dos"])
      await openSel()
      expect(screen.getByText("2 bloques")).toBeInTheDocument()
      fireEvent.click(await screen.findByRole("menuitem", { name: /Habilidades/ }))
      fireEvent.click(await screen.findByRole("menuitem", { name: /Modificar formato/ }))
      // Preview: el resultado ya renderizado debajo, el original tachado y el doc intacto.
      await waitFor(() => expect(view.dom.querySelectorAll("ul.ai-edit-new").length).toBe(2))
      expect(view.dom.querySelectorAll(".ai-edit-old").length).toBe(2)
      expect(texts(view)).toEqual(["Uno", "Dos", "Tres", "Cuatro"])
      expect(mock.sent).toContain("Uno\\n\\nDos")
      await accept()
      await waitFor(() => expect(view.state.doc.child(0).type.name).toBe("bulletList"))
      expect(texts(view)).toEqual(["UnoDos", "Tres", "Cuatro"])
      undo(view.state, view.dispatch)
      expect(texts(view)).toEqual(["Uno", "Dos", "Tres", "Cuatro"])
    })

    test("diff intercalado: solo el bloque cambiado se tacha y su reemplazo va justo debajo", async () => {
      mock.reply = "Uno\n\nDos!\n\nTres"
      const { view } = await setup(five())
      await selectBlocks(view, ["Uno", "Dos", "Tres"])
      await openSel()
      fireEvent.click(await screen.findByRole("menuitem", { name: /Habilidades/ }))
      fireEvent.click(await screen.findByRole("menuitem", { name: /Revisa/ }))
      await waitFor(() => expect(view.dom.querySelector(".ai-edit-new")).not.toBeNull())
      const old = [...view.dom.querySelectorAll(".ai-edit-old")]
      expect(old.map((e) => e.textContent)).toEqual(["Dos"])
      expect(old[0].nextElementSibling).toHaveClass("ai-edit-new")
      expect(old[0].nextElementSibling?.textContent).toBe("Dos!")
    })

    test("N bloques NO contiguos: envía solo los seleccionados, decora solo esos y al aceptar deja intactos los del medio", async () => {
      mock.reply = "Uno X\n\nCuatro X"
      const { view } = await setup(five())
      await selectBlocks(view, ["Cuatro", "Uno"]) // fuera de orden a propósito
      await openSel()
      fireEvent.click(await screen.findByRole("menuitem", { name: /Habilidades/ }))
      fireEvent.click(await screen.findByRole("menuitem", { name: /Mejora la redacción/ }))
      await screen.findByRole("button", { name: /Aceptar/ })
      expect(mock.sent).toContain("Uno")
      expect(mock.sent).toContain("Cuatro")
      expect(mock.sent).not.toContain("Dos")
      expect(mock.sent).not.toContain("Tres")
      const olds = [...view.dom.querySelectorAll("p.ai-edit-old")].map((el) => el.textContent)
      expect(olds).toEqual(["Uno", "Cuatro"])
      await accept()
      await waitFor(() => expect(texts(view)).toEqual(["Uno X", "Cuatro X", "Dos", "Tres"]))
      undo(view.state, view.dispatch)
      expect(texts(view)).toEqual(["Uno", "Dos", "Tres", "Cuatro"])
    })

    // Issue 05 (architecture-review-3): preview y Aceptar deciden por separado dónde va el
    // resultado (barra React vía diffBlocks vs applyAiEdit). Este test los enfrenta: lo que el
    // preview muestra sin lo tachado tiene que ser exactamente lo que queda al aceptar.
    test("N bloques NO contiguos: el preview muestra el mismo orden que deja Aceptar", async () => {
      mock.reply = "Uno X\n\nCuatro X"
      const { view } = await setup(five())
      await selectBlocks(view, ["Uno", "Cuatro"])
      await openSel()
      fireEvent.click(await screen.findByRole("menuitem", { name: /Habilidades/ }))
      fireEvent.click(await screen.findByRole("menuitem", { name: /Mejora la redacción/ }))
      await screen.findByRole("button", { name: /Aceptar/ })
      const shown = [...view.dom.querySelectorAll(":scope > p:not(.ai-edit-old)")].map(
        (el) => el.textContent,
      )
      await accept()
      await waitFor(() => expect(texts(view)).not.toEqual(["Uno", "Dos", "Tres", "Cuatro"]))
      expect(shown).toEqual(texts(view))
    })

    test("selección mixta: el bloque de código también viaja como markdown y su cerco se respeta", async () => {
      mock.reply = "Uno X\n\n```\ny\n```"
      const { view } = await setup({
        type: "doc",
        content: [para("Uno"), { type: "codeBlock", content: [{ type: "text", text: "x" }] }],
      } as TiptapDoc)
      await selectBlocks(view, ["Uno"])
      // el code block no entra en el selector de selectBlocks; se suma a mano
      await hoverBlock(view, "x")
      fireEvent.mouseDown(screen.getByTestId("block-handle"))
      fireEvent.click(screen.getByTestId("block-handle"), { metaKey: true })
      await waitFor(() =>
        expect(view.dom.querySelectorAll(".ProseMirror-selectednoderange").length).toBe(2),
      )
      await openSel()
      fireEvent.click(await screen.findByRole("menuitem", { name: /Habilidades/ }))
      fireEvent.click(await screen.findByRole("menuitem", { name: /Mejora la redacción/ }))
      await accept()
      await waitFor(() => expect(view.state.doc.child(0).textContent).toBe("Uno X"))
      expect(mock.sent).toContain("```")
      expect(view.state.doc.child(1).type.name).toBe("codeBlock")
      expect(view.state.doc.child(1).textContent).toBe("y")
    })

    test.each([
      ["código", { type: "codeBlock", content: [{ type: "text", text: "const a" }] }, "const a"],
      ["callout", { type: "callout", attrs: { kind: "note" }, content: [para("Nota")] }, "Nota"],
    ])("deshabilitado en %s", async (_n, node, text) => {
      const { view } = await setup({ type: "doc", content: [node, para("fin")] } as TiptapDoc)
      await openMenu(view, text)
      expect(await screen.findByRole("menuitem", { name: /Habilidades/ })).toHaveAttribute(
        "aria-disabled",
        "true",
      )
    })

    test("error de la llamada: mensaje y Reintentar repite la misma Habilidad", async () => {
      mock.fail = true
      const { view } = await setup()
      const before = view.state.doc
      await run(view, "Dos", /Mejora la redacción/)
      await screen.findByText(/Failed to fetch/)
      expect(view.state.doc.eq(before)).toBe(true)

      mock.fail = false
      fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }))
      fireEvent.click(await screen.findByRole("button", { name: /Aceptar/ }))
      await waitFor(() => expect(view.state.doc.child(1).textContent).toBe("Dos corto"))
    })

    test("respuesta vacía: error y el documento no cambia", async () => {
      mock.reply = "  "
      const { view } = await setup()
      const before = view.state.doc
      await run(view, "Dos", /Mejora la redacción/)
      await screen.findByText(/respuesta vacía/)
      expect(screen.queryByRole("button", { name: /Aceptar/ })).toBeNull()
      expect(view.state.doc.eq(before)).toBe(true)
    })

    test("el cerco de código de la respuesta se limpia", async () => {
      mock.reply = "```\nDos corto\n```"
      const { view } = await setup()
      await run(view, "Dos", /Mejora la redacción/)
      fireEvent.click(await screen.findByRole("button", { name: /Aceptar/ }))
      await waitFor(() => expect(view.state.doc.child(1).textContent).toBe("Dos corto"))
    })

    test("un cerco sin contenido cuenta como respuesta vacía", async () => {
      mock.reply = "```\n```"
      const { view } = await setup()
      await run(view, "Dos", /Mejora la redacción/)
      await screen.findByText(/respuesta vacía/)
    })

    test("sin Proveedor: mensaje y botón que abre Ajustes", async () => {
      localStorage.clear()
      const openSettings = vi.fn()
      const { view } = await setup(undefined, openSettings)
      await openMenu(view, "Dos")
      fireEvent.click(await screen.findByRole("menuitem", { name: /Habilidades/ }))
      // El menú ya avisa qué falta, sin esperar a correr una Habilidad.
      expect(screen.queryByRole("menuitem", { name: /Mejora la redacción/ })).toBeNull()
      fireEvent.click(await screen.findByRole("menuitem", { name: /Configurá un Proveedor/ }))
      expect(openSettings).toHaveBeenCalled()
    })

    test("solo un modelo de Habilidades elegido: el menú ofrece Habilidades", async () => {
      localStorage.setItem(
        "bita-agent-provider",
        JSON.stringify({
          providers: [
            {
              id: "p",
              kind: "anthropic",
              name: "A",
              apiKey: "k",
              models: [{ id: "m", visible: true }],
            },
          ],
          skillModel: { providerId: "p", modelId: "m" },
        }),
      )
      const { view } = await setup()
      await openMenu(view, "Dos")
      fireEvent.click(await screen.findByRole("menuitem", { name: /Habilidades/ }))
      expect(
        await screen.findByRole("menuitem", { name: /Mejora la redacción/ }),
      ).toBeInTheDocument()
      expect(screen.queryByRole("menuitem", { name: /Configurá un Proveedor/ })).toBeNull()
    })

    test("aceptar valida contra el doc vivo: texto cambiado = error y no aplica", async () => {
      const { view } = await setup()
      await run(view, "Dos", /Mejora la redacción/)
      await screen.findByRole("button", { name: /Aceptar/ })
      // Cambia el texto del target sin cerrar la barra (meta del plugin con su mismo estado).
      const ai = (view.state as unknown as Record<string, unknown>)["aiEdit$"]
      view.dispatch(view.state.tr.insertText("X", 7).setMeta("aiEdit$", { set: ai }))
      fireEvent.click(await screen.findByRole("button", { name: /Aceptar/ }))
      await screen.findByText(/El texto cambió/)
      expect(view.state.doc.child(1).textContent).toBe("DXos")
    })

    test("Esc con el foco fuera del editor (Ajustes) no descarta la barra de error", async () => {
      localStorage.clear()
      const { view } = await setup()
      // Desde la burbuja: corre sin chequear Proveedor y la barra muestra el error.
      view.focus()
      const from = posOf(view, "Dos")
      view.dispatch(
        view.state.tr.setSelection(TextSelection.create(view.state.doc, from, from + 3)),
      )
      fireEvent.click(await screen.findByRole("button", { name: "Habilidades" }))
      fireEvent.click(await screen.findByRole("button", { name: "Mejora la redacción" }))
      await screen.findByText(/Configurá un Proveedor/)
      expect(screen.getByRole("button", { name: "Abrir Ajustes" })).toBeInTheDocument()
      const out = document.body.appendChild(document.createElement("input"))
      out.focus()
      fireEvent.keyDown(out, { key: "Escape" })
      expect(screen.getByText(/Configurá un Proveedor/)).toBeInTheDocument()
      out.remove()
    })

    test("contenedor e hijo seleccionados: va el externo entero y puede perder la cita", async () => {
      mock.reply = "X"
      const { view } = await setup({
        type: "doc",
        content: [{ type: "blockquote", content: [para("A"), para("B")] }],
      } as TiptapDoc)
      // La cita entera (contenedor) y su hijo B, por Mod+click en el asa.
      view.dispatch(view.state.tr.setMeta("flush", true))
      await settle()
      for (const [text, outer] of [["A", "blockquote"], ["B"]]) {
        await hoverBlock(view, text, outer)
        fireEvent.mouseDown(screen.getByTestId("block-handle"))
        fireEvent.click(screen.getByTestId("block-handle"), { metaKey: true })
      }
      await waitFor(() =>
        expect(view.dom.querySelectorAll(".ProseMirror-selectednoderange").length).toBe(2),
      )
      fireEvent.keyDown(screen.getByTestId("block-handle"), { key: "Enter" })
      fireEvent.click(await screen.findByRole("menuitem", { name: /Habilidades/ }))
      fireEvent.click(await screen.findByRole("menuitem", { name: /Mejora la redacción/ }))
      await screen.findByRole("button", { name: /Aceptar/ })
      // ponytail: NodeRangeSelection (contenedor + hijo) revienta al mapearse sobre el replace
      // (bug de @tiptap/extension-node-range, aparte). Acá solo importa qué rango manda `run`.
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2)))
      fireEvent.click(await screen.findByRole("button", { name: /Aceptar/ }))
      await waitFor(() => expect(view.state.doc.child(0).textContent).toBe("X"))
      expect(view.state.doc.child(0).type.name).toBe("paragraph")
      expect(mock.sent).toContain("> A")
    })

    test("editar el documento con la propuesta abierta cierra la barra", async () => {
      const { view } = await setup()
      await run(view, "Dos", /Mejora la redacción/)
      await screen.findByRole("button", { name: /Aceptar/ })
      view.dispatch(view.state.tr.insertText("x", 1))
      await waitFor(() => expect(screen.queryByRole("button", { name: /Aceptar/ })).toBeNull())
    })
  })

  // Desplegable (editor-blocks/01): hover en el título agarra el bloque entero, no el summary.
  test("el menú sobre el título de un Desplegable opera sobre el bloque entero", async () => {
    const { view, onChange } = await setup({
      type: "doc",
      content: [
        {
          type: "details",
          content: [
            { type: "detailsSummary", content: [{ type: "text", text: "Título" }] },
            { type: "detailsContent", content: [para("cuerpo")] },
          ],
        },
        para("Fin"),
      ],
    } as TiptapDoc)
    await openMenu(view, "Título")
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Eliminar/ }))
    await settle()
    await waitFor(() => expect(docTexts(onChange)).toEqual(["Fin"]))
  })
})

describe("drag", () => {
  test("reordenar dos párrafos (drag básico del AC)", async () => {
    const { view, onChange } = await setup()
    await hoverBlock(view, "Uno")

    fireEvent.dragStart(screen.getByTestId("block-handle"), { dataTransfer: dataTransfer() })
    await settle()

    // El drop cae al final del doc (después de "Tres").
    vi.spyOn(view, "posAtCoords").mockReturnValue({ pos: view.state.doc.content.size, inside: -1 })
    fireEvent.dragOver(view.dom, { clientX: 100, clientY: 300 })
    fireEvent.drop(view.dom, { clientX: 100, clientY: 300, dataTransfer: dataTransfer() })
    await settle()

    await waitFor(() => expect(docTexts(onChange)).toEqual(["Dos", "Tres", "Uno"]))
  })

  test("durante el drag aparece la línea guía de 2px y al soltar desaparece", async () => {
    const { view } = await setup()
    await hoverBlock(view, "Uno")
    vi.spyOn(view, "posAtCoords").mockReturnValue({ pos: posOf(view, "Tres"), inside: -1 })

    fireEvent.dragStart(screen.getByTestId("block-handle"), { dataTransfer: dataTransfer() })
    fireEvent.dragOver(view.dom, { clientX: 100, clientY: 300 })

    const line = await screen.findByTestId("drop-line")
    expect(line.style.height).toBe("2px")

    fireEvent.dragEnd(screen.getByTestId("block-handle"))
    await waitFor(() => expect(screen.queryByTestId("drop-line")).toBeNull())
  })
})

describe("zona muerta del asa", () => {
  test("mousedown en la zona muerta del wrapper no roba el foco (preventDefault); el grip queda vivo para el drag", async () => {
    await setup()
    const wrapper = handleRoot()
    const dead = new MouseEvent("mousedown", { bubbles: true, cancelable: true })
    wrapper.dispatchEvent(dead)
    expect(dead.defaultPrevented).toBe(true)
    // El grip NO pasa por el preventDefault: el drag nativo es acción default del mousedown.
    const grip = new MouseEvent("mousedown", { bubbles: true, cancelable: true })
    screen.getByTestId("block-handle").dispatchEvent(grip)
    expect(grip.defaultPrevented).toBe(false)
  })
})

describe("node-range", () => {
  test("click en ⋮⋮ selecciona el bloque (contrato v3) y abre el menú; Shift+click extiende", async () => {
    const { view } = await setup()
    await hoverBlock(view, "Dos")

    // Mod+click: selecciona el bloque SIN abrir el menú.
    fireEvent.mouseDown(screen.getByTestId("block-handle"))
    fireEvent.click(screen.getByTestId("block-handle"), { metaKey: true })
    const mod = view.state.selection as unknown as { ranges: unknown[] }
    expect(mod.ranges.length).toBe(1)
    expect(view.state.selection.from).toBe(5)
    expect(view.state.selection.to).toBe(10)
    expect(screen.queryByRole("menu")).toBeNull()

    // Click simple en ⋮⋮: node-range sobre SOLO ese bloque (p 5..10) + menú abierto.
    fireEvent.mouseDown(screen.getByTestId("block-handle"))
    fireEvent.click(screen.getByTestId("block-handle"))
    const sel = view.state.selection as unknown as { ranges: unknown[] }
    expect(sel.ranges.length).toBe(1)
    expect(view.state.selection.from).toBe(5)
    expect(view.state.selection.to).toBe(10)

    // Shift+mousedown en ⋮⋮ de "Tres" (p 10..16, 4 chars): extiende desde el anchor (5).
    await hoverBlock(view, "Tres")
    fireEvent.mouseDown(screen.getByTestId("block-handle"), { shiftKey: true })
    const extended = view.state.selection as unknown as { ranges: unknown[] }
    expect(extended.ranges.length).toBe(2)
    expect(view.state.selection.from).toBe(5)
    expect(view.state.selection.to).toBe(16)
  })
})

describe("visibilidad del asa (v2: bloque + gutter)", () => {
  // Rects diferenciados por bloque para que el mapeo por Y pueda distinguirlos.
  const stackRects = (view: EditorView) => {
    const blocks = [...view.dom.querySelectorAll("p, h1, h2, h3")]
    blocks.forEach((el, i) => {
      vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
        top: i * 24,
        bottom: (i + 1) * 24,
        left: 0,
        right: 100,
        width: 100,
        height: 24,
      } as DOMRect)
    })
  }
  const hostEl = (container: HTMLElement) => container.firstElementChild as HTMLElement

  test("aparece en la franja izquierda (host incluido) y se esconde fuera de la zona", async () => {
    const { view, container, onChange } = await setup()
    hidden()
    stackRects(view)
    const h = hostEl(container)
    expect(view.state.doc.child(1).textContent).toBe("Dos")

    // La franja izquierda: mousemove que no cae en el contenteditable (el listener vive
    // en document — el asa vive fuera del box del host).
    fireEvent.mouseMove(h, { clientX: -40, clientY: 36 }) // mitad del bloque "Dos"
    await waitFor(visible)

    // Columna de contenido (x al centro del texto): esconder.
    fireEvent.mouseMove(h, { clientX: 50, clientY: 36 })
    await waitFor(hidden)

    // Franja pero con resize de imagen en curso (el target es su overlay): esconder.
    const overlay = document.createElement("div")
    overlay.dataset.resizeOverlay = ""
    document.body.append(overlay)
    fireEvent.mouseMove(h, { clientX: -40, clientY: 36 })
    await waitFor(visible)
    fireEvent.mouseMove(overlay, { clientX: -40, clientY: 36 })
    await waitFor(hidden)
    overlay.remove()

    // Franja otra vez y debajo del último bloque: aparecer y esconder.
    fireEvent.mouseMove(h, { clientX: -40, clientY: 36 })
    await waitFor(visible)
    fireEvent.mouseMove(h, { clientX: -40, clientY: 999 })
    await waitFor(hidden)

    // El target del mapeo es "Dos": el menú del asa (abierta desde la franja) opera sobre él.
    fireEvent.mouseMove(h, { clientX: -40, clientY: 36 })
    await waitFor(visible)
    fireEvent.keyDown(screen.getByTestId("block-handle"), { key: " " })
    fireEvent.click(await screen.findByRole("menuitem", { name: /Convertir a/ }))
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Encabezado 1/ }))
    await settle()
    await waitFor(() => expect(lastDoc(onChange).content?.[1]?.type).toBe("heading"))
  })

  test("Esc limpia la selección tras Mod+click y tras cerrar el menú", async () => {
    const { view } = await setup()
    stackRects(view)
    const halos = () => view.dom.querySelectorAll("p.ProseMirror-selectednoderange").length
    const grip = () => screen.getByTestId("block-handle")

    // Mod+click: el foco NO puede quedarse en el ⋮⋮ (Esc no llegaría al editor).
    await hoverBlock(view, "Dos")
    fireEvent.mouseDown(grip())
    grip().focus()
    fireEvent.click(grip(), { metaKey: true })
    await waitFor(() => expect(halos()).toBe(1))
    await waitFor(() => expect(view.hasFocus()).toBe(true))
    fireEvent.keyDown(document.activeElement!, { key: "Escape" })
    await waitFor(() => expect(halos()).toBe(0))

    // Click → menú → Esc lo cierra → el siguiente Esc limpia la selección.
    await hoverBlock(view, "Tres")
    fireEvent.mouseDown(grip())
    fireEvent.click(grip())
    await screen.findByRole("menu")
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull())
    await waitFor(() => expect(view.hasFocus()).toBe(true))
    fireEvent.keyDown(document.activeElement!, { key: "Escape" })
    await waitFor(() => expect(halos()).toBe(0))
  })

  test("multi-select NO contiguo: Mod+click agrega, click simple fuera del set reemplaza", async () => {
    const { view } = await setup()
    stackRects(view)
    // Click en ⋮⋮ del asa de hover sobre "Dos": agrega "Dos" al set.
    await hoverBlock(view, "Dos")
    fireEvent.mouseDown(screen.getByTestId("block-handle"))
    fireEvent.click(screen.getByTestId("block-handle"))
    await waitFor(() =>
      expect(view.dom.querySelectorAll("p.ProseMirror-selectednoderange").length).toBeGreaterThan(
        0,
      ),
    )

    // Mod+click en ⋮⋮ sobre "Tres": AGREGA (no reemplaza) — set = Dos + Tres.
    await hoverBlock(view, "Tres")
    fireEvent.mouseDown(screen.getByTestId("block-handle"))
    fireEvent.click(screen.getByTestId("block-handle"), { metaKey: true })
    await waitFor(() =>
      expect(view.dom.querySelectorAll("p.ProseMirror-selectednoderange").length).toBe(2),
    )

    // Click simple sobre "Uno" (fuera del set): reemplaza — set = Uno.
    await hoverBlock(view, "Uno")
    fireEvent.mouseDown(screen.getByTestId("block-handle"))
    fireEvent.click(screen.getByTestId("block-handle"))
    await waitFor(() =>
      expect(view.dom.querySelectorAll("p.ProseMirror-selectednoderange").length).toBe(1),
    )

    // Al perder la selección de bloques (texto), los halos se limpian.
    const pos = posOf(view, "Uno")
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos + 1)))
    await waitFor(() =>
      expect(view.dom.querySelectorAll("p.ProseMirror-selectednoderange").length).toBe(0),
    )
  })
})
