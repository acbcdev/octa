import { useEffect, useRef, useSyncExternalStore } from "react"
import { useLatest } from "@/core/lib/hooks/use-latest"
import type { ReactNode } from "react"
import { useKey } from "@/core/lib/hooks/use-key"
import { createRoot } from "react-dom/client"
import { DOMSerializer, Slice } from "@tiptap/pm/model"
import type { Fragment, Node } from "@tiptap/pm/model"
import { Plugin, PluginKey } from "@tiptap/pm/state"
import type { EditorState } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import type { Editor } from "@tiptap/react"
import { AlertCircleIcon, CheckIcon, Loader2Icon, Undo2Icon } from "lucide-react"
import { cn, lastSentence } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Kbd } from "@/core/ui/kbd"
import { useAgentUi } from "@/agent/agent-ui"
import { EDIT_SKILLS, NoProviderError, runEditSkill } from "@/core/agent/edit-skill"
import { docToMarkdown, markdownToDoc } from "@/core/lib/tiptap-markdown"

// Habilidades inline (Acción AI): plugin de ProseMirror con estado por meta. El preview es
// decoración, NUNCA una transacción del doc (el autosave de 800 ms lo persistiría).
type AiState = {
  // Rango que se reemplaza entero con el markdown devuelto, en coords del doc.
  from: number
  to: number
  blocks: number[] // bloques seleccionados (orden de doc), para teñir y Reintentar
  skill: number
  md: string // lo que se envió a la IA, para validar al aceptar
  inline?: boolean // selección dentro del bloque (burbuja): resalte en línea, no bloque teñido
  phase: "loading" | "preview" | "error"
  result?: string
  error?: string
  noProvider?: boolean
  thinking?: Live // reasoning en vivo durante "loading"
}

// Reasoning en vivo FUERA del estado de PM: una transacción por token re-armaría las
// decoraciones, y el widget de la barra (key fija por fase) no se re-pinta igual.
// Se muestra por FRASES completas (sin markdown) y como mucho una cada 1.2 s: token a token
// parpadea y no se alcanza a leer.
const STEP_MS = 1200
type Live = {
  raw: string
  shown: string
  at: number
  subs: Set<() => void>
  push: (d: string) => void
}
export const live = (): Live => {
  const l: Live = {
    raw: "",
    shown: "",
    at: 0,
    subs: new Set(),
    push: (d) => {
      l.raw += d
      const s = lastSentence(l.raw)
      if (!s || s === l.shown || Date.now() - l.at < STEP_MS) return
      l.shown = s
      l.at = Date.now()
      l.subs.forEach((f) => f())
    },
  }
  return l
}
function Thinking({ l }: { l?: Live }) {
  const text = useSyncExternalStore(
    (f) => {
      l?.subs.add(f)
      return () => l?.subs.delete(f)
    },
    () => l?.shown ?? "",
  )
  return <span className="flex-1 truncate text-muted-foreground">{text || "Trabajando…"}</span>
}

const key = new PluginKey<AiState | null>("aiEdit")
const setState = (editor: Editor, s: AiState | null) =>
  editor.view.dispatch(editor.state.tr.setMeta(key, { set: s }))

// La burbuja de formato se oculta mientras hay una Habilidad en curso.
export const aiActive = (state: EditorState) => !!key.getState(state)

// `positions` = bloques seleccionados (contiguos o no); nunca incluye bloques no seleccionados del medio.
export type RunAiEdit = (
  positions: number[],
  skill: number,
  range?: { from: number; to: number },
) => void

const surface =
  "-mx-3 my-4 flex min-h-14 items-center gap-3 rounded-lg border border-foreground/8 bg-secondary px-5 py-3 text-base shadow-lg animate-in fade-in-0 slide-in-from-top-1 duration-100 motion-reduce:animate-none"

type Actions = { accept: () => void; discard: () => void; retry: () => void; settings: () => void }

function Bar({ s, accept, discard, retry, settings }: { s: AiState } & Actions) {
  if (s.phase === "loading")
    return (
      <div className={surface}>
        <Loader2Icon className="size-5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" />
        <Thinking l={s.thinking} />
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          Cancelar <Kbd>Esc</Kbd>
        </span>
      </div>
    )
  if (s.phase === "error")
    return (
      <div className={surface}>
        <AlertCircleIcon className="size-4 shrink-0 text-destructive" />
        <span className="flex-1 text-destructive">{s.error}</span>
        <Button
          size="sm"
          variant="ghost"
          onMouseDown={(e) => e.preventDefault()}
          onClick={s.noProvider ? settings : retry}
        >
          {s.noProvider ? "Abrir Ajustes" : "Reintentar"}
        </Button>
        <Kbd>Esc</Kbd>
      </div>
    )
  const explain = EDIT_SKILLS[s.skill].mode === "explain"
  return (
    <div className={cn(surface, explain && "items-start")}>
      {explain ? (
        <p className="max-h-60 flex-1 overflow-y-auto whitespace-pre-wrap">{s.result}</p>
      ) : (
        <span className="flex-1 truncate">{EDIT_SKILLS[s.skill].label}</span>
      )}
      <Button
        size="icon"
        variant="ghost"
        aria-label="Descartar (Esc)"
        onMouseDown={(e) => e.preventDefault()}
        onClick={discard}
      >
        <Undo2Icon className="size-4" />
      </Button>
      <Button
        size="icon"
        aria-label={explain ? "Insertar debajo (Enter)" : "Aceptar (Enter)"}
        onMouseDown={(e) => e.preventDefault()}
        onClick={accept}
      >
        <CheckIcon className="size-4" />
      </Button>
    </div>
  )
}

const parse = (schema: Editor["schema"], md: string) =>
  schema.nodeFromJSON(markdownToDoc(md)).content
// El slice de un rango trae sus envoltorios (un ítem sale como `- ítem`): el modelo ve lo mismo que el chat.
export const sliceMd = (state: EditorState, from: number, to: number) =>
  docToMarkdown({ type: "doc", content: state.doc.slice(from, to, true).content.toJSON() })
// Fin del bloque de nivel superior que contiene `to`: ahí va el preview y la cita de Explica.
const afterTop = (state: EditorState, to: number) => {
  const $to = state.doc.resolve(to)
  return $to.depth ? $to.after(1) : to
}

type Span = { from: number; to: number }

function blockSpans(doc: Node, blocks: number[]): Span[] | null {
  const spans: Span[] = []
  for (const pos of blocks) {
    const node = doc.nodeAt(pos)
    if (!node) return null
    const to = pos + node.nodeSize
    if (to > doc.content.size) return null
    const last = spans.at(-1)
    if (last && last.to === pos) last.to = to
    else spans.push({ from: pos, to })
  }
  return spans
}

function spansMd(state: EditorState, spans: Span[]): string {
  if (spans.length === 1) return sliceMd(state, spans[0].from, spans[0].to)
  return spans.map(({ from, to }) => sliceMd(state, from, to).trim()).join("\n\n")
}

// Diff por bloque para el preview: bloques seleccionados vs. bloques del resultado, LCS por `eq`.
// Las listas se comparan ítem a ítem (las del rango se recorren por dentro, las devueltas se parten).
type BlockOp = { t: "eq" | "del"; node: Node; pos: number } | { t: "ins"; node: Node; list?: Node }
const isList = (n: Node) => n.type.name.endsWith("List")
function diffBlocks(doc: Node, spans: Span[], parsed: Fragment): BlockOp[] {
  const a: Array<{ node: Node; pos: number }> = []
  for (const { from, to } of spans) {
    for (let pos = from; pos < to;) {
      const $p = doc.resolve(pos)
      // Fin de un contenedor (lista, o la lista de un ítem seleccionado): seguir tras él.
      if ($p.depth && pos === $p.end()) {
        pos = $p.after()
        continue
      }
      const node = doc.nodeAt(pos)!
      if (isList(node) && pos + node.nodeSize <= to) pos += 1
      else {
        a.push({ node, pos })
        pos += node.nodeSize
      }
    }
  }
  const b: Array<{ node: Node; list?: Node }> = []
  parsed.forEach((n) =>
    isList(n) ? n.forEach((it) => b.push({ node: it, list: n })) : b.push({ node: n }),
  )
  const L = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      L[i][j] = a[i].node.eq(b[j].node) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const ops: BlockOp[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i].node.eq(b[j].node)) {
      ops.push({ t: "eq", ...a[i++] })
      j++
    } else if (i < a.length && (j === b.length || L[i + 1][j] >= L[i][j + 1]))
      ops.push({ t: "del", ...a[i++] }) // el viejo primero: queda arriba de su reemplazo
    else ops.push({ t: "ins", ...b[j++] })
  }
  return ops
}

function widget(render: () => ReactNode) {
  return () => {
    const el = document.createElement("div")
    el.contentEditable = "false"
    const root = createRoot(el)
    root.render(render())
    return Object.assign(el, { unmount: () => queueMicrotask(() => root.unmount()) })
  }
}

// Foco fuera del editor (p. ej. Ajustes abierto desde la barra): la tecla no es nuestra.
// Sí lo es con foco en body, en el editor/barra o en un dialog que contiene al editor (Repaso).
function isAiFocusInScope(editor: Editor): boolean {
  const a = document.activeElement
  return (
    !a ||
    a === document.body ||
    editor.view.dom.contains(a) ||
    !!a.closest("[role=dialog]")?.contains(editor.view.dom)
  )
}

// Registra el plugin y devuelve `{ run, dismissIfActive }`. Lo llama el Editor (monta en todo ancho)
// y pasa `run` por prop al menú de bloque y a la burbuja; `dismissIfActive` participa en la cadena
// explícita de Escape de `editor.tsx`.
export function useAiEdit(editor: Editor) {
  const abort = useRef<AbortController | null>(null)
  const { openSettings } = useAgentUi()
  const cur = () => key.getState(editor.state) ?? null

  const discard = () => {
    abort.current?.abort()
    setState(editor, null)
    editor.commands.focus()
  }
  const accept = () => {
    const s = cur()
    if (!s?.result) return
    // Un solo tr: el plugin se cierra con el mismo meta, un ⌘Z deshace todo.
    const { tr, schema } = editor.state
    // Validado contra el doc vivo: si el texto ya no es el que se envió, error y no se cierra.
    const spans = s.inline ? null : blockSpans(editor.state.doc, s.blocks)
    const currentMd = s.inline
      ? s.to <= editor.state.doc.content.size
        ? sliceMd(editor.state, s.from, s.to)
        : null
      : spans
        ? spansMd(editor.state, spans)
        : null
    if (currentMd !== s.md)
      return setState(editor, {
        ...s,
        phase: "error",
        error: "El texto cambió mientras la IA trabajaba",
        noProvider: false,
      })
    const parsed = parse(schema, s.result)
    if (EDIT_SKILLS[s.skill].mode === "explain")
      tr.insert(afterTop(editor.state, s.to), schema.nodes.blockquote.create(null, parsed))
    // Semántica de pegar: slice abierto, así un párrafo devuelto se funde en el bloque de una
    // selección en línea y una lista devuelta sobre un ítem entra en la misma lista.
    else if (s.inline || !spans || spans.length === 1)
      tr.replaceRange(s.from, s.to, Slice.maxOpen(parsed))
    else {
      // Bloques no contiguos: se borran los tramos posteriores en orden inverso y se reemplaza
      // el primer tramo, dejando intactos los bloques no seleccionados del medio.
      for (let i = spans.length - 1; i >= 1; i--) tr.delete(spans[i].from, spans[i].to)
      tr.replaceRange(spans[0].from, spans[0].to, Slice.maxOpen(parsed))
    }
    editor.view.dispatch(tr.setMeta(key, { set: null }))
    editor.commands.focus()
  }

  // Sin `range` reemplaza los bloques enteros; con `range` (burbuja) solo esa selección.
  const run: RunAiEdit = (positions, skill, range) => {
    const { doc } = editor.state
    // Contenedor e hijo a la vez: queda el más externo (el hijo ya viaja dentro del contenedor).
    let end = -1
    const blocks = positions
      .toSorted((a, b) => a - b)
      .filter((pos) => {
        if (pos < end || !doc.nodeAt(pos)) return false
        end = pos + doc.nodeAt(pos)!.nodeSize
        return true
      })
    if (!blocks.length) return
    const from = range?.from ?? blocks[0]
    const to = range?.to ?? end
    const spans = range ? null : blockSpans(doc, blocks)
    const md = range ? sliceMd(editor.state, from, to) : spansMd(editor.state, spans!)
    const base = { from, to, blocks, md, inline: !!range, skill }
    abort.current?.abort()
    const ctl = (abort.current = new AbortController())
    const thinking = live()
    setState(editor, { ...base, phase: "loading", thinking })
    runEditSkill(skill, md, ctl.signal, thinking.push).then(
      (result) => !ctl.signal.aborted && setState(editor, { ...base, phase: "preview", result }),
      (e: Error) =>
        !ctl.signal.aborted &&
        setState(editor, {
          ...base,
          phase: "error",
          error: e.message,
          noProvider: e instanceof NoProviderError,
        }),
    )
  }

  // Siempre apunta al closure más reciente (el plugin se registra una sola vez).
  const retry = () => {
    const s = cur()
    if (s) run(s.blocks, s.skill, s.inline ? s : undefined)
  }
  const actions = useLatest<Actions>({ accept, discard, retry, settings: openSettings })

  useEffect(() => {
    const plugin = new Plugin<AiState | null>({
      key,
      state: {
        init: () => null,
        apply(tr, prev) {
          const meta = tr.getMeta(key) as { set: AiState | null } | undefined
          if (meta) return meta.set
          // Cualquier cambio del doc cierra la barra: no se aplica sobre texto que ya cambió.
          return tr.docChanged ? null : prev
        },
      },
      view: () => ({
        update: (view) => !key.getState(view.state) && abort.current?.abort(),
        destroy: () => abort.current?.abort(),
      }),
      props: {
        decorations(state) {
          const s = key.getState(state)
          if (!s || s.to > state.doc.content.size) return null
          const spans = s.inline ? null : blockSpans(state.doc, s.blocks)
          if (!s.inline && !spans) return null
          const stop = { stopEvent: () => true, ignoreSelection: true }
          const preview = s.phase === "preview" && EDIT_SKILLS[s.skill].mode !== "explain"
          // La barra va siempre arriba del primer bloque.
          const decos = [
            Decoration.widget(
              s.blocks[0],
              widget(() => (
                <Bar
                  s={s}
                  accept={() => actions.current.accept()}
                  discard={() => actions.current.discard()}
                  retry={() => actions.current.retry()}
                  settings={() => actions.current.settings()}
                />
              )),
              { ...stop, side: -1, key: `bar-${s.phase}-${s.error ?? ""}` },
            ),
          ]
          const result = preview ? s.result : undefined
          const ser = DOMSerializer.fromSchema(state.schema)
          const node = (n: Node) => ser.serializeNode(n) as HTMLElement
          const mark = (el: HTMLElement, cls: string) => {
            el.contentEditable = "false"
            el.classList.add(cls)
            return el
          }
          // ponytail: DOMSerializer sin node views (to-do sin checkbox, código sin resaltado).
          if (s.inline) {
            decos.push(
              Decoration.inline(s.from, s.to, {
                class: result ? "ai-edit-sel ai-edit-old" : "ai-edit-sel",
              }),
            )
            if (result) {
              const parsed = parse(state.schema, result)
              const one = parsed.childCount === 1 && parsed.firstChild!.isTextblock
              // Un párrafo devuelto va en línea tras el tachado; si trae estructura, debajo del bloque.
              decos.push(
                Decoration.widget(
                  one ? s.to : afterTop(state, s.to),
                  () => {
                    const el = document.createElement(one ? "span" : "div")
                    el.append(ser.serializeFragment(one ? parsed.firstChild!.content : parsed))
                    return mark(el, one ? "ai-edit-ins" : "ai-edit-new")
                  },
                  { ...stop, side: 1, key: `new-${result}` },
                ),
              )
            }
          } else if (!result)
            for (const pos of s.blocks)
              decos.push(
                Decoration.node(pos, pos + state.doc.nodeAt(pos)!.nodeSize, {
                  // Mismo halo que la Selección de bloque — un solo look de "bloque marcado".
                  class: "ProseMirror-selectednoderange",
                }),
              )
          else {
            // Diff intercalado: cada bloque cambiado tachado y su reemplazo justo debajo.
            let at = s.from
            diffBlocks(state.doc, spans!, parse(state.schema, result)).forEach((op, k) => {
              if (op.t !== "ins") {
                at = op.pos + op.node.nodeSize
                if (op.t === "del")
                  decos.push(Decoration.node(op.pos, at, { class: "ai-edit-old" }))
                return
              }
              const inList = isList(state.doc.resolve(at).parent)
              const isItem = !!op.list
              decos.push(
                Decoration.widget(
                  at,
                  () => {
                    // Un ítem fuera de una lista lleva su lista; un bloque dentro de una lista, un <li>.
                    if (isItem === inList) return mark(node(op.node), "ai-edit-new")
                    if (isItem)
                      return mark(
                        node(op.list!.type.create(op.list!.attrs, op.node)),
                        "ai-edit-new",
                      )
                    const li = document.createElement("li")
                    li.append(node(op.node))
                    return mark(li, "ai-edit-new")
                  },
                  // side creciente: varios insertos en la misma posición salen en orden.
                  { ...stop, side: k + 1, key: `ins-${k}-${result}` },
                ),
              )
            })
          }
          return DecorationSet.create(state.doc, decos)
        },
      },
    })
    editor.registerPlugin(plugin)
    return () => {
      editor.unregisterPlugin(key)
    }
  }, [editor, actions]) // actions = ref estable de useLatest: no re-registra el plugin

  // `window` + capture corre ANTES que el keydown de Radix: Enter acepta el preview.
  // Escape vive en la cadena explícita de editor.tsx (vía dismissIfActive).
  useKey(
    (e) => {
      const s = key.getState(editor.state)
      if (!s || e.key !== "Enter" || s.phase !== "preview") return
      if (!isAiFocusInScope(editor)) return
      e.stopPropagation()
      e.preventDefault()
      actions.current.accept()
    },
    { capture: true },
  )

  const dismissIfActive = (): boolean => {
    if (!cur() || !isAiFocusInScope(editor)) return false
    actions.current.discard()
    return true
  }

  return { run, dismissIfActive }
}
