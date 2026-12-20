import type { ReactNode } from "react"
import type { Node } from "@tiptap/pm/model"
import type { Editor } from "@tiptap/react"
import {
  ClipboardIcon,
  CodeIcon,
  CopyIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  ListIcon,
  ListTodoIcon,
  QuoteIcon,
  SigmaIcon,
  SettingsIcon,
  SparklesIcon,
  WandSparklesIcon,
  Trash2Icon,
  TypeIcon,
} from "lucide-react"
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/core/ui/dropdown-menu"
import { NODE } from "@/core/lib/tiptap-markdown"
import { EDIT_SKILLS } from "@/core/agent/edit-skill"
import { EDIT_SKILL_ICONS, sliceMd } from "@/core/components/ai-edit"
import type { Picked } from "@/core/agent/attachments"
import { parseAgentSettings, PROVIDER_KEY, resolveSkillModel } from "@/core/agent/provider"
import { editEmptyMath } from "@/core/components/ecuacion"
import { isLive, topmostBlocks, type BlockTarget } from "@/core/components/blocks/block-tree"
import { copyBlocks, duplicateBlocks, removeBlocks } from "@/core/components/blocks/block-ops"

const itemIcon = "size-4 text-fg-secondary"

export const CONVERTS: Array<{
  label: string
  icon: ReactNode
  can: (editor: Editor) => boolean
  apply: (editor: Editor, t: BlockTarget) => unknown
}> = [
  {
    label: "Párrafo",
    icon: <TypeIcon />,
    can: (e) => e.can().setParagraph(),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().setParagraph().run(),
  },
  {
    label: "Heading 1",
    icon: <Heading1Icon />,
    can: (e) => e.can().setHeading({ level: 1 }),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().setHeading({ level: 1 }).run(),
  },
  {
    label: "Heading 2",
    icon: <Heading2Icon />,
    can: (e) => e.can().setHeading({ level: 2 }),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().setHeading({ level: 2 }).run(),
  },
  {
    label: "Heading 3",
    icon: <Heading3Icon />,
    can: (e) => e.can().setHeading({ level: 3 }),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().setHeading({ level: 3 }).run(),
  },
  {
    label: "Lista",
    icon: <ListIcon />,
    can: (e) => e.can().toggleBulletList(),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().toggleBulletList().run(),
  },
  {
    label: "To-do",
    icon: <ListTodoIcon />,
    can: (e) => e.can().toggleTaskList(),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().toggleTaskList().run(),
  },
  {
    label: "Cita",
    icon: <QuoteIcon />,
    can: (e) => e.can().toggleBlockquote(),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().toggleBlockquote().run(),
  },
  {
    label: "Código",
    icon: <CodeIcon />,
    can: (e) => e.can().toggleCodeBlock(),
    apply: (e, t) => e.chain().setTextSelection(rangeOf(t)).focus().toggleCodeBlock().run(),
  },
  {
    label: "Ecuación",
    icon: <SigmaIcon />,
    can: () => true,
    apply: (e, t) => {
      const isItem = t.node.type.name === "listItem" || t.node.type.name === "taskItem"
      const latex = (isItem ? t.node.firstChild : t.node)?.textContent.trim() ?? ""
      const math = { type: NODE.blockMath, attrs: { latex } }
      if (!isItem) {
        e.chain()
          .focus()
          .insertContentAt({ from: t.pos, to: t.pos + t.node.nodeSize }, math)
          .run()
      } else {
        e.chain()
          .setTextSelection(t.pos + 2)
          .focus()
          .liftListItem(t.node.type.name)
          .command(({ tr }) => {
            const $p = tr.selection.$from
            tr.replaceWith($p.before(), $p.after(), e.schema.nodeFromJSON(math))
            return true
          })
          .run()
      }
      if (!latex) editEmptyMath(e.view)
    },
  },
]

const rangeOf = (t: BlockTarget) => ({
  from: t.pos + 1,
  to: t.pos + t.node.nodeSize - 1,
})

const BLOCK_LABELS: Record<string, string> = {
  paragraph: "Párrafo",
  bulletList: "Lista",
  orderedList: "Lista numerada",
  taskList: "To-do",
  blockquote: "Cita",
  codeBlock: "Código",
  horizontalRule: "Divisor",
  table: "Tabla",
  image: "Imagen",
  [NODE.blockMath]: "Ecuación en bloque",
  [NODE.callout]: "Callout",
  [NODE.details]: "Desplegable",
}
const labelOf = (n: Node) =>
  n.type.name === "heading" ? `Heading ${n.attrs.level}` : BLOCK_LABELS[n.type.name]

export const blockLabel = (doc: Node, t: BlockTarget) =>
  labelOf(t.node) ?? labelOf(doc.resolve(t.pos).parent)

const preview = (md: string) => {
  const t = md.replace(/\s+/g, " ")
  return t.length > 30 ? `${t.slice(0, 30)}…` : t
}
const AI_EDITABLE = new Set(["paragraph", "heading", "blockquote", "listItem", "taskItem"])

export function blockMenu(
  t: BlockTarget,
  editor: Editor,
  runAi: (positions: number[], skill: number) => void,
  openSettings: () => void,
  ask: (p: Picked) => void,
  sel: BlockTarget[] = [],
): ReactNode {
  const staleAny = (bs: BlockTarget[]) => bs.some((b) => !isLive(editor.state.doc, b))
  const stale = () => !isLive(editor.state.doc, t)
  const multi = sel.length > 1
  const blocks = multi ? sel.toSorted((a, b) => a.pos - b.pos) : [t]
  const editable = blocks.filter((b) => AI_EDITABLE.has(b.node.type.name))
  const hasProvider = !!resolveSkillModel(parseAgentSettings(localStorage.getItem(PROVIDER_KEY)))
  const label = multi ? `${sel.length} bloques` : blockLabel(editor.state.doc, t)

  return (
    <>
      {label && <DropdownMenuLabel className="text-fg-secondary">{label}</DropdownMenuLabel>}
      <DropdownMenuSub>
        <DropdownMenuSubTrigger disabled={multi}>
          <TypeIcon className={itemIcon} /> Convertir a
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="min-w-40">
          {CONVERTS.map((c) => (
            <DropdownMenuItem
              key={c.label}
              disabled={!c.can(editor)}
              onSelect={() => {
                if (stale()) return
                c.apply(editor, t)
              }}
            >
              <span className="[&>svg]:size-3.5">{c.icon}</span> {c.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem onSelect={() => duplicateBlocks(editor.view, blocks)}>
        <CopyIcon className={itemIcon} /> Duplicar
        <DropdownMenuShortcut>⌘D</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={() => {
          void copyBlocks(editor, blocks)
        }}
      >
        <ClipboardIcon className={itemIcon} /> Copiar
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => removeBlocks(editor.view, blocks)}>
        <Trash2Icon className={itemIcon} /> Eliminar
        <DropdownMenuShortcut>Del</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuSub>
        <DropdownMenuSubTrigger disabled={!editable.length}>
          <WandSparklesIcon className={itemIcon} /> Habilidades
          {!editable.length && (
            <span className="ml-auto mr-2 whitespace-nowrap text-xs text-muted-foreground">
              Solo texto
            </span>
          )}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="min-w-48">
          {!hasProvider && (
            <DropdownMenuItem onSelect={openSettings}>
              <SettingsIcon className={itemIcon} /> Configurá un Proveedor
            </DropdownMenuItem>
          )}
          {hasProvider &&
            EDIT_SKILLS.map((sk, i) => {
              const Icon = EDIT_SKILL_ICONS[sk.id]
              return (
                <DropdownMenuItem
                  key={sk.id}
                  onSelect={() => {
                    if (staleAny(blocks)) return
                    runAi(
                      blocks.map((b) => b.pos),
                      i,
                    )
                  }}
                >
                  <Icon className={itemIcon} /> {sk.label}
                </DropdownMenuItem>
              )
            })}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem
        className="whitespace-nowrap"
        onSelect={() => {
          if (staleAny(blocks)) return
          const top = topmostBlocks(blocks)
          const body = top
            .map((b) => sliceMd(editor.state, b.pos, b.pos + b.node.nodeSize).trim())
            .join("\n\n")
          ask({
            label: multi ? `${top.length} bloques` : `Bloque: «${preview(t.node.textContent)}»`,
            attachment: { kind: "text", tag: "bloque", attrs: {}, body },
          })
        }}
      >
        <SparklesIcon className={itemIcon} /> Preguntar a la IA
      </DropdownMenuItem>
    </>
  )
}
