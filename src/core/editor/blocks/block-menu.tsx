import type { ReactNode } from "react"
import type { Editor } from "@tiptap/react"
import {
  CircleCheckIcon,
  CircleHelpIcon,
  ClipboardIcon,
  CopyIcon,
  ListTreeIcon,
  SigmaIcon,
  SettingsIcon,
  SparklesIcon,
  WandSparklesIcon,
  Trash2Icon,
  TypeIcon,
  type LucideIcon,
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
import { EDIT_SKILLS, type EditSkillId } from "@/core/agent/edit-skill"
import { sliceMd } from "@/core/editor/ai-edit-engine"
import type { Picked } from "@/core/agent/attachments"
import { parseAgentSettings, PROVIDER_KEY, resolveSkillModel } from "@/core/agent/provider"
import { editEmptyMath } from "@/core/editor/ecuacion"
import { isLive, topmostBlocks, type BlockTarget } from "@/core/editor/blocks/block-tree"
import { BLOCK_TYPES, blockLabel } from "@/core/editor/blocks/block-types"
import { copyBlocks, duplicateBlocks, removeBlocks } from "@/core/editor/blocks/block-ops"

export { blockLabel }

// Mapa de íconos UI por habilidad (vive en la capa UI, fuera de core/agent).
const EDIT_SKILL_ICONS: Record<EditSkillId, LucideIcon> = {
  improve: WandSparklesIcon,
  review: CircleCheckIcon,
  explain: CircleHelpIcon,
  format: ListTreeIcon,
}

const itemIcon = "size-4 text-fg-secondary"

export const CONVERTS: Array<{
  label: string
  icon: ReactNode
  can: (editor: Editor, t?: BlockTarget) => boolean
  apply: (editor: Editor, t: BlockTarget) => unknown
}> = [
  ...BLOCK_TYPES.map((b) => ({
    label: b.label,
    icon: <b.icon />,
    can: (e: Editor, t?: BlockTarget) => b.can(e, t),
    apply: (e: Editor, t: BlockTarget) => b.apply(e, t),
  })),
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
              disabled={!c.can(editor, t)}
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
