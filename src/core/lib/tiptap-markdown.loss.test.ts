import { Editor, type Content } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import Highlight from "@tiptap/extension-highlight"
import TaskItem from "@tiptap/extension-task-item"
import { TaskList } from "@tiptap/extension-task-list"
import { BlockMath, InlineMath } from "@tiptap/extension-mathematics"
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table"
import { Callout } from "@/core/editor/callout"
import { EditorImage } from "@/core/editor/images/editor-image"
import { markdownLoses, markdownToDoc } from "@/core/lib/tiptap-markdown"
import type { TiptapDoc } from "@/core/types/database"

// El JSON como lo guarda el editor: con todos los attrs por defecto puestos.
function saved(content: Content): TiptapDoc {
  const editor = new Editor({
    extensions: [
      StarterKit,
      Highlight,
      TaskList,
      TaskItem.configure({ nested: true }),
      Table,
      TableRow,
      TableHeader,
      TableCell,
      Callout,
      EditorImage,
      InlineMath,
      BlockMath,
    ],
    content,
  })
  const json = editor.getJSON() as TiptapDoc
  editor.destroy()
  return json
}

const text = (value: string, mark?: object) => ({
  type: "text",
  text: value,
  ...(mark && { marks: [mark] }),
})
const paragraph = (...content: object[]) => ({ type: "paragraph", content })
const doc = (...content: object[]) => ({ type: "doc", content })

test("lo que Markdown representa no cuenta como pérdida", () => {
  const markdown = [
    "# Título",
    "**bold** *italic* ***ambos*** `code` ~~strike~~ $x^2$",
    "- uno\n- dos",
    "1. uno\n2. dos",
    "- [ ] falta\n- [x] listo",
    "> cita",
    "> [!TIP]\n> consejo",
    "```js\nconst a = 1\n```",
    "| a | b |\n| --- | --- |\n| 1 |  |",
    '![alt](https://x.com/a.png "w=320")',
    "$$\ny\n$$",
    "---",
  ].join("\n\n")
  expect(markdownLoses(saved(markdownToDoc(markdown) as Content))).toBe(false)
})

test("una URL linkeada a sí misma y las líneas en blanco no cuentan como pérdida", () => {
  const url = "https://x.com/a"
  const content = doc(paragraph(text(url, { type: "link", attrs: { href: url } })), {
    type: "paragraph",
  })
  expect(markdownLoses(saved(content))).toBe(false)
})

test("una URL linkeada en medio de una frase no cuenta como pérdida", () => {
  const url = "https://x.com/a"
  const link = { type: "link", attrs: { href: url } }
  expect(markdownLoses(saved(doc(paragraph(text("ver "), text(url, link), text(" hoy")))))).toBe(
    false,
  )
})

test.each([
  ["link con texto propio", { type: "link", attrs: { href: "https://x.com" } }],
  ["underline", { type: "underline" }],
  ["highlight", { type: "highlight" }],
])("%s es pérdida", (_name, mark) => {
  expect(markdownLoses(saved(doc(paragraph(text("hola", mark)))))).toBe(true)
})

test("una lista anidada es pérdida", () => {
  const item = (...content: object[]) => ({ type: "listItem", content })
  const list = (...content: object[]) => ({ type: "bulletList", content })
  const content = doc(list(item(paragraph(text("a")), list(item(paragraph(text("b")))))))
  expect(markdownLoses(saved(content))).toBe(true)
})

test("un desplegable es pérdida", () => {
  const content: TiptapDoc = {
    type: "doc",
    content: [
      {
        type: "details",
        content: [
          { type: "detailsSummary", content: [text("título")] },
          { type: "detailsContent", content: [paragraph(text("cuerpo"))] },
        ],
      },
    ],
  }
  expect(markdownLoses(content)).toBe(true)
})
