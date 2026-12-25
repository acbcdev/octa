import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { TextSelection } from "@tiptap/pm/state"
import { undo } from "@tiptap/pm/history"
import type { EditorView } from "@tiptap/pm/view"
import { AgentUiContext, noopAgentUi } from "@/agent/agent-ui-context"
import {
  createFakeEditSkillRunner,
  NoProviderError,
  type EditSkillRunner,
} from "@/core/agent/edit-skill"
import { EditSkillRunnerProvider } from "@/core/editor/ai-edit"
import { live } from "@/core/editor/ai-edit-state"
import { Editor } from "@/core/editor/editor"
import type { TiptapDoc } from "@/core/types/database"

// Ticket 08 (editar-con-ia) + Issue 05 (architecture-review-3):
// Habilidades inline ejecutadas detrás del seam `EditSkillRunner` inyectable
// (sin `vi.mock` de proveedor ni seeding manual de `localStorage`).

const doc = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "hola " },
        { type: "text", text: "mundo", marks: [{ type: "bold" }] },
        { type: "text", text: " cruel" },
      ],
    },
    { type: "paragraph", content: [{ type: "text", text: "otro" }] },
  ],
} as TiptapDoc

async function setup(
  from: number,
  to: number,
  opts: {
    runner?: EditSkillRunner
    openSettings?: () => void
    touchBlocks?: boolean
  } = {},
) {
  const runner = opts.runner ?? createFakeEditSkillRunner("mundo corto")
  const openSettings = opts.openSettings ?? vi.fn()
  const { container } = render(
    <AgentUiContext value={{ ...noopAgentUi, openSettings }}>
      <EditSkillRunnerProvider runner={runner}>
        <Editor content={doc} touchBlocks={opts.touchBlocks} />
      </EditSkillRunnerProvider>
    </AgentUiContext>,
  )
  const pm = await waitFor(() => container.querySelector<HTMLElement>(".ProseMirror")!)
  pm.focus()
  const view = (pm as HTMLElement & { editor: { view: EditorView } }).editor.view
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)))
  return { view, openSettings }
}

const press = (el: Element) => {
  fireEvent.mouseDown(el)
  fireEvent.click(el)
}

async function runBubbleSkill(label: string) {
  press(await screen.findByRole("button", { name: "Habilidades" }))
  press(await screen.findByRole("button", { name: label }))
}

test("seleccionar → Habilidad → Aceptar reescribe solo el rango; ⌘Z lo restaura", async () => {
  let resolveReply!: (value: string) => void
  const runner = createFakeEditSkillRunner(
    () =>
      new Promise<string>((resolve) => {
        resolveReply = resolve
      }),
  )
  const { view } = await setup(6, 11, { runner }) // "mundo"
  await runBubbleSkill("Mejora la redacción")

  // Burbuja y popover se cierran; resalte en línea del rango, no bloque teñido.
  await screen.findByText(/Trabajando/)
  await waitFor(() => expect(screen.queryByTestId("bubble-menu")).toBeNull())
  expect(view.dom.querySelector(".ai-edit-sel")).not.toBeNull()
  expect(view.dom.querySelector(".ProseMirror-selectednoderange")).toBeNull()

  resolveReply("mundo corto")
  fireEvent.click(await screen.findByRole("button", { name: /Aceptar/ }))
  await waitFor(() => expect(view.state.doc.child(0).textContent).toBe("hola mundo corto cruel"))
  expect(view.state.doc.child(1).textContent).toBe("otro")

  undo(view.state, view.dispatch)
  expect(view.state.doc.child(0).textContent).toBe("hola mundo cruel")
  expect(view.state.doc.child(0).child(1).marks[0].type.name).toBe("bold")
})

test("NoProviderError muestra botón Abrir Ajustes y abre Ajustes al hacer click", async () => {
  const openSettings = vi.fn()
  const runner = createFakeEditSkillRunner(new NoProviderError())
  await setup(6, 11, { runner, openSettings })
  await runBubbleSkill("Mejora la redacción")

  await screen.findByText("Configurá un Proveedor para usar la IA")
  fireEvent.click(screen.getByRole("button", { name: "Abrir Ajustes" }))
  expect(openSettings).toHaveBeenCalledTimes(1)
})

test("error + Reintentar vuelve a ejecutar la Habilidad y aplica el resultado", async () => {
  const runner = createFakeEditSkillRunner([new Error("Fallo de red"), "planeta"])
  const { view } = await setup(6, 11, { runner })
  await runBubbleSkill("Revisa")

  await screen.findByText("Fallo de red")
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }))

  fireEvent.click(await screen.findByRole("button", { name: /Aceptar/ }))
  await waitFor(() => expect(view.state.doc.child(0).textContent).toBe("hola planeta cruel"))
  expect(runner.calls).toHaveLength(2)
})

test("timeout muestra error recuperable con botón Reintentar", async () => {
  const runner = createFakeEditSkillRunner(
    new Error("El modelo no respondió en 30 s. Probá con otro modelo en Ajustes."),
  )
  await setup(6, 11, { runner })
  await runBubbleSkill("Mejora la redacción")

  await screen.findByText(/El modelo no respondió en 30 s/)
  expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument()
})

test("modo Explica muestra la explicación e inserta un blockquote debajo sin alterar el original", async () => {
  const runner = createFakeEditSkillRunner("Se refiere al planeta Tierra.")
  const { view } = await setup(6, 11, { runner })
  await runBubbleSkill("Explica")

  await screen.findByText("Se refiere al planeta Tierra.")
  fireEvent.click(screen.getByRole("button", { name: /Insertar debajo/ }))
  await waitFor(() => expect(view.state.doc.child(1).type.name).toBe("blockquote"))
  expect(view.state.doc.child(0).textContent).toBe("hola mundo cruel")
  expect(view.state.doc.child(1).textContent).toBe("Se refiere al planeta Tierra.")
  expect(view.state.doc.child(2).textContent).toBe("otro")
})

test("selección que cruza bloques: Habilidades deshabilitado", async () => {
  await setup(3, 21)
  expect(await screen.findByRole("button", { name: "Habilidades" })).toBeDisabled()
})

test("reasoning en vivo: frases completas, sin markdown, una cada 1.2 s", () => {
  vi.useFakeTimers()
  try {
    const l = live()
    l.push("**Analizar** el texto. Despu")
    expect(l.shown).toBe("Analizar el texto.") // la frase a medias no se muestra
    l.push("és reviso. Listo")
    expect(l.shown).toBe("Analizar el texto.") // throttle: aún no pasó 1.2 s
    vi.advanceTimersByTime(1200)
    l.push(".")
    expect(l.shown).toBe("Después reviso.")
  } finally {
    vi.useRealTimers()
  }
})

// Pantalla Nota en mobile: bloques touch, sin BlockControls. La Acción AI la monta el Editor.
test("mobile (390px, bloques touch): Habilidad desde la burbuja muestra la barra y el preview", async () => {
  const w = window.innerWidth
  window.innerWidth = 390
  try {
    const { view } = await setup(6, 11, { touchBlocks: true })
    expect(screen.queryByTestId("block-handle")).toBeNull() // sin gutter de hover
    await runBubbleSkill("Mejora la redacción")
    fireEvent.click(await screen.findByRole("button", { name: /Aceptar/ }))
    await waitFor(() => expect(view.state.doc.child(0).textContent).toBe("hola mundo corto cruel"))
  } finally {
    window.innerWidth = w
  }
})
