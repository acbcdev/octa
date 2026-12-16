import { useCallback, useImperativeHandle, useLayoutEffect, useRef, useState } from "react"
import type { Ref } from "react"
import { useEventListener } from "@/core/lib/hooks/use-event-listener"
import { useKey } from "@/core/lib/hooks/use-key"
import { useLatest } from "@/core/lib/hooks/use-latest"
import { EditorContent, ReactNodeViewRenderer, useEditor } from "@tiptap/react"
import type { Content } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import Image from "@tiptap/extension-image"
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight"
import { TaskList } from "@tiptap/extension-task-list"
import TaskItem from "@tiptap/extension-task-item"
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table"
import { NodeRange } from "@tiptap/extension-node-range"
import { Bold } from "@tiptap/extension-bold"
import Blockquote from "@tiptap/extension-blockquote"
import { TextStyleKit } from "@tiptap/extension-text-style"
import Highlight from "@tiptap/extension-highlight"
import { BlockMath, InlineMath } from "@tiptap/extension-mathematics"
import "katex/dist/katex.min.css"
import { createLowlight, common } from "lowlight"
import { Fragment, Slice } from "@tiptap/pm/model"
import type { EditorView } from "@tiptap/pm/view"
import { sinkListItem, liftListItem } from "@tiptap/pm/schema-list"
import { Extension } from "@tiptap/react"
import type { TiptapDoc } from "@/core/types/database"
import { uploadNoteImageWithToast } from "@/core/components/upload-note-image"
import { markdownToDoc } from "@/core/lib/tiptap-markdown"
import { CodeBlockView } from "@/core/components/code-block"
import { Desplegable } from "@/core/components/desplegable"
import { Callout } from "@/core/components/callout"
import { ImageView } from "@/core/components/image-view"
import { Outline } from "@/core/components/outline"
import { SlashMenu, isSlashMenuActive, slashMenuPluginKey } from "@/core/components/slash-menu"
import { exitSuggestion } from "@tiptap/suggestion"
import { BlockMarquee } from "@/core/components/block-marquee"
import { OCTA_MIME, copyWithMath, editLatex, pasteOcta } from "@/core/components/ecuacion"
import { FormatBubbleMenu } from "@/core/components/bubble-menu"
import { useAiEdit } from "@/core/components/ai-edit"
import { TableHoverControls } from "@/core/components/table-controls"
import { BlockControls } from "@/core/components/block-controls"
import { BlockHoldDrag, BlockTouch } from "@/core/components/block-touch"
import { useIsMobile } from "@/core/lib/hooks/use-mobile"
import { BlockFlip } from "@/core/components/block-flip"
import { LinkHover } from "@/core/components/link-hover"
import { PlainUrlLinks } from "@/core/components/plain-url-links"
import { CrossBlockSelect } from "@/core/components/cross-block-select"
import { BlockSelectionKeys, collapseBlockSelection } from "@/core/components/block-selection-keys"
import { EditorLightbox } from "@/core/components/editor-lightbox"
import { collectImages, type LightboxImage } from "@/core/components/editor-lightbox-utils"

const lowlight = createLowlight(common)

// Teclado de formato (ADR 0019): mod+B es del sidebar (shadcn) — el editor lo suelta para no
// hacer doble efecto; bold del editor = mod+Shift+B (mod+Alt+B es del índice del notebook,
// y por eso el blockquote suelta su Mod-Shift-b default — queda en el slash menu). mod+\ limpia todas las marks (incluidas
// color y highlight); el resto de defaults de Tiptap queda (I, mod+Shift+X, mod+E, mod+Shift+H).
const EditorBold = Bold.extend({
  addKeyboardShortcuts() {
    return {
      "Mod-b": () => false,
      "Mod-Shift-b": () => this.editor.commands.toggleBold(),
    }
  },
})

const FormatKeys = Extension.create({
  name: "formatKeys",
  addKeyboardShortcuts() {
    return { "Mod-\\": () => this.editor.commands.unsetAllMarks() }
  },
})

const CodeBlock = CodeBlockLowlight.extend({
  addNodeView: () => ReactNodeViewRenderer(CodeBlockView),
}).configure({ lowlight })

const ResizableImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const w = element.getAttribute("width")
          if (w) return Number.parseInt(w, 10) || null
          const styleW = element.style.width
          if (styleW) return Number.parseInt(styleW, 10) || null
          return null
        },
        renderHTML: (attributes: { width: number | null }) => {
          if (!attributes.width) return {}
          return { width: String(attributes.width), style: `width: ${attributes.width}px` }
        },
      },
      // height solo para CLS: se persiste en onLoad y permite reservar aspect-ratio
      // antes de que la imagen decodifique en la próxima visita.
      height: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const h = element.getAttribute("height")
          if (h) return Number.parseInt(h, 10) || null
          return null
        },
        renderHTML: (attributes: { height: number | null }) => {
          if (!attributes.height) return {}
          return { height: String(attributes.height) }
        },
      },
    }
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView)
  },
})

function editorExtensions(onMathClick: (pos: number) => void) {
  return [
    StarterKit.configure({
      link: { openOnClick: false },
      codeBlock: false,
      bold: false,
      dropcursor: false,
      blockquote: false,
    }),
    // `> ` + espacio es del Desplegable (editor-blocks/01): la cita queda solo por /cita. Pegar
    // `> texto` sigue dando cita (eso es el parser de tiptap-markdown, no una input rule).
    Blockquote.extend({ addInputRules: () => [], addKeyboardShortcuts: () => ({}) }),
    ...Desplegable,
    EditorBold,
    CodeBlock,
    ResizableImage,
    // resizable true (historia 5): sin migración — colwidth es attr con default null y solo
    // nace al arrastrar un borde. La UI de filas/columnas vive en table-controls.tsx.
    // El NodeView de prosemirror-tables arma su propio DOM (div.tableWrapper + table) y
    // SUELTA los HTMLAttributes — ahí manda index.css (.tableWrapper). td/th/padding/borders
    // viven en index.css.
    Table.configure({
      resizable: true,
      HTMLAttributes: {
        class: "my-4 block w-max max-w-full overflow-x-auto border-collapse text-sm",
      },
    }),
    TableRow,
    TableHeader,
    TableCell,
    // To-do (Menú slash, historia 2): TaskList/TaskItem no vienen en StarterKit.
    TaskList,
    TaskItem.configure({ nested: true }),
    // Callout (editor-blocks/03): nodo propio con node view (ícono clickeable).
    Callout,
    // Menú slash (historia 2): trigger `/`, popup cmdk en portal.
    SlashMenu,
    // Bloques (historia 6): node-range para multi-bloque (click ⋮⋮ / Shift+click / drag).
    // El handle vive en block-controls.tsx; unique-id se omite (el plugin no lee ids y
    // grabaría `id` en el JSON persistido de cada nota).
    NodeRange,
    CrossBlockSelect,
    BlockFlip,
    PlainUrlLinks,
    BlockSelectionKeys,
    // Formato visible (historia 4): color y highlight son marks oficiales con la paleta fija
    // de 8 (ver bubble-menu.tsx). TextStyleKit trae TextStyle + Color; el resto (fuentes,
    // line-height, background-color) no se usa — fuera.
    TextStyleKit.configure({
      backgroundColor: false,
      fontFamily: false,
      fontSize: false,
      lineHeight: false,
    }),
    Highlight.configure({ multicolor: true }),
    FormatKeys,
    // Ecuación (editor-blocks/02): input rules default ($$x$$ inline, $$$x$$$ bloque). KaTeX
    // tira en sintaxis rota y el node view cae al LaTeX crudo como texto.
    // Paste rico de Gemini: `<span class="math-inline" data-math="\pm">`. Sin esta regla el
    // HTML cae al texto `$\pm$` literal.
    InlineMath.extend({
      parseHTML() {
        return [
          ...(this.parent?.() ?? []),
          {
            tag: "span.math-inline[data-math]",
            getAttrs: (el) => ({ latex: (el as HTMLElement).getAttribute("data-math") }),
          },
        ]
      },
    }).configure({ onClick: (_, pos) => onMathClick(pos) }),
    BlockMath.configure({
      katexOptions: { displayMode: true },
      onClick: (_, pos) => onMathClick(pos),
    }),
  ]
}

// Pega texto plano con sintaxis Markdown (**bold**, # heading, - lista...) como nodos
// formateados en vez de texto literal. Si el portapapeles trae HTML (paste rico), no toca nada.
function pasteIntoEditor(
  view: EditorView,
  event: ClipboardEvent,
  onPaste?: (text: string) => string,
) {
  // Copia propia con ecuaciones (ver copyWithMath): el HTML viene en el MIME de Octa.
  // En la reentrada de pasteHTML devuelve false y ProseMirror pega el slice por default.
  if (event.clipboardData?.getData(OCTA_MIME)) return pasteOcta(view, event)
  // Imagen en el portapapeles (screenshot copiado, o archivo copiado del finder):
  // sube al store y lo inserta. Sin esto, pegar imagen era un silencio total —
  // `raw` venía vacío y caía al default de ProseMirror, que no hace nada.
  const image = event.clipboardData?.items
    ? [...event.clipboardData.items].find((i) => i.type.startsWith("image/"))
    : null
  if (image) {
    const file = image.getAsFile()
    if (file) {
      event.preventDefault()
      const node = view.state.schema.nodes.image
      uploadNoteImageWithToast(file, (src) => {
        view.dispatch(
          view.state.tr.replaceSelection(new Slice(Fragment.from(node.create({ src })), 0, 0)),
        )
      })
      return true
    }
  }

  const raw = event.clipboardData?.getData("text/plain")
  const html = event.clipboardData?.getData("text/html")
  if (!raw || html) return false

  const text = onPaste ? onPaste(raw) : raw
  if (!text.trim()) return true

  const doc = markdownToDoc(text)
  const nodes = (doc.content ?? []).map((n) => view.state.schema.nodeFromJSON(n))
  const slice = new Slice(Fragment.from(nodes), 0, 0)
  view.dispatch(view.state.tr.replaceSelection(slice))
  return true
}

function handleEditorTab(view: EditorView, event: KeyboardEvent) {
  if (event.key !== "Tab") return false
  // En una celda (y fuera de una lista anidada) Tab es del keymap de la tabla de
  // ProseMirror: salta a la celda siguiente y en la última crea fila (historia 5).
  // Devolver false lo deja pasar al keymap en vez de insertar indentación.
  const { $from } = view.state.selection
  let inCell = false
  let inList = false
  for (let d = $from.depth; d > 0; d--) {
    const name = $from.node(d).type.name
    if (name === "tableCell" || name === "tableHeader") inCell = true
    if (name === "listItem" || name === "taskItem") inList = true
  }
  if (inCell && !inList) return false
  event.preventDefault()
  // En lista: anida/saca el ítem. Si no aplica (primer ítem, fuera de lista), Tab
  // inserta indentación — antes era un no-op total.
  const itemType = view.state.schema.nodes.listItem
  if (itemType) {
    const sunk = event.shiftKey
      ? liftListItem(itemType)(view.state, view.dispatch)
      : sinkListItem(itemType)(view.state, view.dispatch)
    if (sunk) return true
  }
  if (event.shiftKey) {
    // Borra hasta 4 espacios pegados al cursor (el indent que insertó Tab).
    const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 4), $from.parentOffset)
    const n = / +$/.exec(before)?.[0].length ?? 0
    if (n) view.dispatch(view.state.tr.delete($from.pos - n, $from.pos))
  } else {
    view.dispatch(view.state.tr.insertText("    "))
  }
  return true
}

export type EditorHandle = {
  // Paste "smart" del título (notes/05): el resto del texto pegado entra al cuerpo, arriba de todo.
  insertMarkdownAtStart: (text: string) => void
  // Click en la zona vacía debajo del contenido (notes/07): pone el cursor al final, como en
  // Notion/Docs, en vez de no hacer nada.
  focusEnd: () => void
  // Type-to-focus (ADR 0017): el hook tiene que preguntar si la letra ya cae adentro del editor.
  isFocused: () => boolean
}

// Editor Tiptap (notes/01). StarterKit = headings, bold/italic/strike/code, listas, codeBlock,
// blockquote, hr. WYSIWYG, MIT, sin Tiptap Cloud. content se guarda/recarga como JSON (notes.content).
// Image: solo lectura de nodos existentes (notas importadas de Notion) — no hay upload desde la app.
export function Editor({
  content,
  onChange,
  onPaste,
  touchBlocks = false,
  outline = true,
  label = "Contenido de la nota",
  ref,
}: {
  content: TiptapDoc
  onChange?: (doc: TiptapDoc) => void
  // Preprocesa el texto pegado antes del parseo Markdown (notes/05: le da la 1ra línea al
  // título si estaba vacío). Devuelve el texto que efectivamente se inserta en el body.
  onPaste?: (text: string) => string
  // Acciones de bloque en touch (barra sobre el teclado + asa + long-press) en vez del gutter por
  // hover. Opt-in: el vaul del sheet no convive con el focus-trap de un Radix Dialog (NoteDialog).
  touchBlocks?: boolean
  // Rail de headings: no tiene sentido dentro de una card chica (ProposalCard).
  outline?: boolean
  label?: string
  ref?: Ref<EditorHandle>
}) {
  const isMobile = useIsMobile()
  const host = useRef<HTMLDivElement>(null)
  // Señal de rescaneo para el Outline: sube en cada cambio de contenido.
  const [version, setVersion] = useState(0)
  const [lbOpen, setLbOpen] = useState(false)
  const [lbIndex, setLbIndex] = useState(0)
  const [lbImages, setLbImages] = useState<LightboxImage[]>([])
  const lbOpenRef = useLatest(lbOpen)

  // onClick de las Ecuaciones solo recibe (node, pos): el editor llega por ref. Se asigna desde
  // un layout effect con el editor montado, no en onCreate: ese dispara también en instancias
  // que nunca se montan, y su `.view` revienta en nodeDOM.
  const editorRef = useRef<{ view: EditorView }>(undefined)

  const editor = useEditor({
    extensions: editorExtensions((pos) => editLatex(editorRef.current?.view, pos)),
    content: content as Content,
    onUpdate: ({ editor: updated }) => {
      setVersion((v) => v + 1)
      onChange?.(updated.getJSON() as TiptapDoc)
    },
    editorProps: {
      attributes: { role: "textbox", "aria-multiline": "true", "aria-label": label },
      handlePaste: (view, event) => pasteIntoEditor(view, event, onPaste),
      handleClickOn(_view, _pos, node) {
        if (node.type.name === "image") {
          const src = (node.attrs as { src?: string }).src
          const alt = (node.attrs as { alt?: string }).alt
          if (src) {
            // view.state.doc contiene la doc fresca al momento del click
            const docJSON = _view.state.doc.toJSON() as TiptapDoc
            openLightboxRef.current(src, alt, docJSON)
            return true
          }
        }
        return false
      },
      // Tab/Shift-Tab siempre capturados: hunden/suben el ítem de lista y fuera de una lista
      // no hacen nada — pero NUNCA dejan que el browser mueva el foco fuera del editor.
      handleDOMEvents: {
        copy: (view, event) => copyWithMath(view, event, false),
        cut: (view, event) => copyWithMath(view, event, true),
        keydown: handleEditorTab,
      },
    },
  })
  useLayoutEffect(() => {
    editorRef.current = editor ?? undefined
  }, [editor])

  const openLightbox = useCallback(
    (src: string, alt?: string, docOverride?: TiptapDoc) => {
      const currentDoc = docOverride ?? (editor?.getJSON() as TiptapDoc | undefined) ?? content
      const imgs = collectImages(currentDoc)
      if (imgs.length === 0) {
        if (!src) return
        setLbImages([{ src, alt }])
        setLbIndex(0)
        setLbOpen(true)
        return
      }
      let idx = imgs.findIndex((i) => i.src === src)
      if (idx < 0) idx = 0
      setLbImages(imgs)
      setLbIndex(idx)
      setLbOpen(true)
    },
    [editor, content],
  )
  // useEditor (arriba) lo lee desde sus handlers, que corren después del commit.
  const openLightboxRef = useLatest(openLightbox)

  // Acción AI: acá y no en BlockControls, que en touch no monta. Antes del Esc de abajo: los dos
  // escuchan en window+capture y el de la Habilidad tiene que correr primero.
  const runAi = useAiEdit(editor)

  // Un solo Esc saca el foco del editor; dentro de un Dialog el siguiente lo cierra.
  // Capture en window (mismo truco que field-pill.tsx): Radix escucha en capture de document,
  // antes que ProseMirror, y solo respeta defaultPrevented. Con la marca puesta PM tampoco corre
  // sus handleKeyDown (handleDOMEvents.keydown existe → runCustomHandler ve defaultPrevented),
  // así que el cierre del menú slash también se hace acá.
  useKey(
    (e) => {
      if (!editor || e.key !== "Escape" || lbOpenRef.current || !editor.view.hasFocus()) return
      // Popover abierto con el foco aún en el editor (paletas del bubble): el Esc es suyo.
      if (document.querySelector('[data-slot="popover-content"]')) return
      e.preventDefault()
      // Menú slash abierto: Esc cierra el popup y el foco se queda — el `/` queda como texto.
      if (isSlashMenuActive(editor.view)) exitSuggestion(editor.view, slashMenuPluginKey)
      // Selección de bloque: el primer Esc la colapsa a texto y el foco se queda.
      else if (!collapseBlockSelection(editor.view)) editor.view.dom.blur()
    },
    { capture: true, enabled: !!editor },
  )

  // Delegación DOM: click en <img> dentro de ProseMirror abre lightbox.
  // Complementa handleClickOn: en jsdom handleClickOn no siempre dispara con fireEvent,
  // y además cubre imágenes renderizadas fuera de la gestión de ProseMirror (fallback).
  useEventListener(host, "click", (e) => {
    const img = e.target instanceof Element ? e.target.closest("img") : null
    if (!img || !host.current?.contains(img)) return
    if (!img.closest(".ProseMirror")) return
    const src = img.getAttribute("src")
    if (!src) return
    const alt = img.getAttribute("alt") ?? undefined
    e.preventDefault()
    openLightboxRef.current(src, alt)
  })

  useImperativeHandle(
    ref,
    () => ({
      insertMarkdownAtStart(text: string) {
        const nodes = markdownToDoc(text).content
        if (editor && nodes?.length)
          editor
            .chain()
            .insertContentAt(0, nodes as Content)
            .run()
      },
      focusEnd() {
        editor?.chain().focus("end").run()
      },
      isFocused() {
        return editor?.isFocused ?? false
      },
    }),
    [editor],
  )

  // El Outline va fuera del contenteditable (adentro de .ProseMirror sería contenido editable del
  // documento) y primero en el flujo, que es lo que necesita su sticky. Ver ADR 0007.
  return (
    <div ref={host} className="relative">
      {outline && <Outline host={host} version={version} />}
      <EditorContent editor={editor} className="tiptap-host" />
      {/* Tablas (historia 5): + y handles por hover. */}
      {editor && <TableHoverControls editor={editor} host={host} />}
      {/* Bloques (historia 6): + ⋮⋮ por hover, menú y drag. En touch no hay hover: BlockTouch.
          Mantener apretado un bloque lo arrastra en los dos. */}
      {editor &&
        (touchBlocks && isMobile ? (
          <BlockTouch editor={editor} />
        ) : (
          <>
            <BlockControls editor={editor} host={host} runAi={runAi} />
            <BlockHoldDrag editor={editor} />
          </>
        ))}
      {editor && <BlockMarquee editor={editor} host={host} />}
      <LinkHover host={host} />
      {/* Bubble de formato (historia 4): aparece con selección no vacía. */}
      {editor && <FormatBubbleMenu editor={editor} runAi={runAi} />}
      <EditorLightbox
        images={lbImages}
        index={lbIndex}
        open={lbOpen}
        onOpenChange={setLbOpen}
        onIndexChange={setLbIndex}
      />
    </div>
  )
}
