import { createContext, useContext, useEffect, useRef, useSyncExternalStore } from "react"
import type { ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { DOMSerializer } from "@tiptap/pm/model"
import type { Node } from "@tiptap/pm/model"
import { Plugin } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import type { Editor } from "@tiptap/react"
import { AlertCircleIcon, CheckIcon, Loader2Icon, Undo2Icon } from "lucide-react"
import { useLatest } from "@/core/hooks/use-latest"
import { useKey } from "@/core/hooks/use-key"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Kbd } from "@/core/ui/kbd"
import { useAgentUi } from "@/agent/agent-ui-context"
import {
  defaultEditSkillRunner,
  EDIT_SKILLS,
  NoProviderError,
  type EditSkillRunner,
} from "@/core/agent/edit-skill"
import {
  afterTop,
  applyAiEdit,
  blockSpans,
  diffBlocks,
  isList,
  parseMarkdownFragment,
  prepareAiEditTarget,
} from "@/core/editor/ai-edit-engine"
import { aiEditKey, live, type AiState, type Live } from "@/core/editor/ai-edit-state"

const EditSkillRunnerContext = createContext<EditSkillRunner>(defaultEditSkillRunner)

export function EditSkillRunnerProvider({
  runner,
  children,
}: {
  runner: EditSkillRunner
  children: ReactNode
}) {
  return <EditSkillRunnerContext value={runner}>{children}</EditSkillRunnerContext>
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

const setState = (editor: Editor, s: AiState | null) =>
  editor.view.dispatch(editor.state.tr.setMeta(aiEditKey, { set: s }))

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
export function useAiEdit(editor: Editor, runnerOverride?: EditSkillRunner) {
  const abort = useRef<AbortController | null>(null)
  const { openSettings } = useAgentUi()
  const contextRunner = useContext(EditSkillRunnerContext)
  const runner = runnerOverride ?? contextRunner
  const cur = () => aiEditKey.getState(editor.state) ?? null

  const discard = () => {
    abort.current?.abort()
    setState(editor, null)
    editor.commands.focus()
  }
  const accept = () => {
    const s = cur()
    if (!s?.result) return
    const applied = applyAiEdit(editor.state, s, s.result)
    if (!applied.ok)
      return setState(editor, {
        ...s,
        phase: "error",
        error: applied.error,
        noProvider: false,
      })
    // Un solo tr: el plugin se cierra con el mismo meta, un ⌘Z deshace todo.
    editor.view.dispatch(applied.tr.setMeta(aiEditKey, { set: null }))
    editor.commands.focus()
  }

  // Sin `range` reemplaza los bloques enteros; con `range` (burbuja) solo esa selección.
  const run: RunAiEdit = (positions, skill, range) => {
    const base = prepareAiEditTarget(editor.state, positions, skill, range)
    if (!base) return
    abort.current?.abort()
    const ctl = (abort.current = new AbortController())
    const thinking = live()
    setState(editor, { ...base, phase: "loading", thinking })
    runner({ skill, markdown: base.md, abortSignal: ctl.signal, onReasoning: thinking.push }).then(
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
    // Montaje lento: useEditor ya destruyó esta instancia y va a crear otra (el effect re-corre).
    // Registrar acá duplica el plugin en StrictMode: unregisterPlugin es no-op si está destruido.
    if (editor.isDestroyed) return
    const plugin = new Plugin<AiState | null>({
      key: aiEditKey,
      state: {
        init: () => null,
        apply(tr, prev) {
          const meta = tr.getMeta(aiEditKey) as { set: AiState | null } | undefined
          if (meta) return meta.set
          // Cualquier cambio del doc cierra la barra: no se aplica sobre texto que ya cambió.
          return tr.docChanged ? null : prev
        },
      },
      view: () => ({
        update: (view) => !aiEditKey.getState(view.state) && abort.current?.abort(),
        destroy: () => abort.current?.abort(),
      }),
      props: {
        decorations(state) {
          const s = aiEditKey.getState(state)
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
              const parsed = parseMarkdownFragment(state.schema, result)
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
            diffBlocks(state.doc, spans!, parseMarkdownFragment(state.schema, result)).forEach(
              (op, k) => {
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
              },
            )
          }
          return DecorationSet.create(state.doc, decos)
        },
      },
    })
    editor.registerPlugin(plugin)
    return () => {
      editor.unregisterPlugin(aiEditKey)
    }
  }, [editor, actions]) // actions = ref estable de useLatest: no re-registra el plugin

  // `window` + capture corre ANTES que el keydown de Radix: Enter acepta el preview.
  // Escape vive en la cadena explícita de editor.tsx (vía dismissIfActive).
  useKey(
    (e) => {
      const s = aiEditKey.getState(editor.state)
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
