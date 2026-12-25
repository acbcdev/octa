import { useState } from "react"
import { Ellipsis, RotateCcw, Trash2 } from "lucide-react"
import { Button } from "@/core/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/core/ui/dropdown-menu"
import { Editor } from "@/core/editor"
import { docToMarkdown, markdownToDoc } from "@/core/lib/tiptap-markdown"
import { skillNameError, isEdited, type EffectiveSkill } from "@/core/agent/skills"
import { useLatest } from "@/core/hooks/use-latest"
import { useDebouncedCallback } from "@/core/hooks/use-debounced-callback"
import type { SkillDraft } from "@/agent/use-skill-editor"

export type { SkillDraft }

// Click en una zona vacía = foco al prompt, con el cursor al final (como el body del notebook).
// Los controles conservan su propio click.
function focusPrompt(e: React.MouseEvent<HTMLElement>) {
  if ((e.target as HTMLElement).closest("input,button,[role=menuitem],.ProseMirror")) return
  const pm = e.currentTarget.querySelector<HTMLElement>(".ProseMirror")
  if (!pm) return
  pm.focus()
  const range = document.createRange()
  range.selectNodeContents(pm)
  range.collapse(false)
  const sel = window.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
}

// Un built-in intacto no tiene nada que restaurar; un nuevo sin guardar se descarta con "Borrar".
function SkillMenu({ skill, onRemove }: { skill: EffectiveSkill; onRemove: () => void }) {
  if (skill.builtin && !isEdited(skill)) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Acciones del skill">
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem variant={skill.builtin ? undefined : "destructive"} onSelect={onRemove}>
          {skill.builtin ? <RotateCcw /> : <Trash2 />}
          {skill.builtin ? "Restaurar de fábrica" : "Borrar skill"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// El Store guarda description y prompt recortados: se compara contra eso, si no un espacio al
// final dejaría la nota "sucia" para siempre. Solo se guarda un estado válido y sucio.
function check(d: SkillDraft, saved: SkillDraft, taken: string[]) {
  const error = skillNameError(d.name, taken)
  const noPrompt = d.prompt.trim() === ""
  const dirty =
    d.name !== saved.name ||
    d.description.trim() !== saved.description ||
    d.prompt.trim() !== saved.prompt
  return { error, noPrompt, dirty, savable: !error && !noPrompt && dirty }
}

function saveStatus(
  skill: EffectiveSkill,
  { error, noPrompt, dirty }: ReturnType<typeof check>,
  saveError?: string | null,
) {
  if (!dirty) return skill.builtin && !isEdited(skill) ? "de fábrica" : "guardado"
  if (error) return error
  if (noPrompt) return "falta el prompt, no se guarda"
  return saveError || "guardando…"
}

// Cuerpo de nota para un Skill (estructura del notebook): título grande (el nombre) → caption mono
// (descripción) → cuerpo Tiptap (el prompt, guardado como markdown). Autosave como el Borrador de
// nota (ADR 0021): debounce de 800 ms y flush al desmontar. Solo se guarda un estado válido
// (nombre sin error y prompt no vacío): un skill nuevo no toca el Store hasta entonces.
export function SkillNote({
  skill,
  taken,
  saveError,
  onClearError,
  onSave,
  onRemove,
}: {
  skill: EffectiveSkill
  taken: string[]
  saveError?: string | null
  onClearError?: () => void
  onSave: (d: SkillDraft) => void
  onRemove: () => void
}) {
  const saved: SkillDraft = {
    name: skill.name,
    description: skill.description,
    prompt: skill.prompt,
  }
  const [d, setD] = useState(saved)
  // El Editor es no controlado (`content` solo se lee al montar): el padre remonta esta nota
  // (key) cuando el prompt cambia por fuera, p. ej. al restaurar.
  const [doc] = useState(() => markdownToDoc(skill.prompt))
  const checked = check(d, saved, taken)
  const { error, noPrompt, dirty } = checked

  // Salir de la nota (otro skill, minimizar, cerrar Ajustes) flushea: no pierde lo tipeado.
  const save = useDebouncedCallback(onSave, 800, { flushOnUnmount: true })
  // El Editor puede traer un onChange viejo: se lee todo por ref. Solo se agenda un estado
  // guardable; si el cambio lo deja inválido o igual a lo guardado, se descarta el pendiente.
  const latest = useLatest({ d, saved, taken, onClearError })
  function edit(patch: Partial<SkillDraft>) {
    const cur = latest.current
    const next = { ...cur.d, ...patch }
    cur.onClearError?.()
    setD(next)
    if (check(next, cur.saved, cur.taken).savable) save(next)
    else save.cancel()
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" onClick={focusPrompt}>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="flex items-center justify-end">
          <SkillMenu
            skill={skill}
            onRemove={() => {
              save.cancel()
              onRemove()
            }}
          />
        </div>
        <div className="mt-3 flex items-baseline text-5xl font-semibold tracking-tight">
          <span aria-hidden className="text-muted-foreground">
            /
          </span>
          <input
            aria-label="Nombre del skill"
            autoFocus={!skill.builtin && skill.name === ""}
            autoComplete="off"
            // El nombre de un built-in es la clave de su override: no se cambia.
            disabled={skill.builtin}
            placeholder="nombre-del-skill"
            value={d.name}
            onChange={(e) => edit({ name: e.target.value })}
            className="min-w-0 flex-1 bg-transparent leading-tight outline-none placeholder:text-muted-foreground/60 disabled:cursor-default"
          />
        </div>
        <input
          aria-label="Descripción del skill"
          autoComplete="off"
          placeholder="Descripción corta"
          value={d.description}
          onChange={(e) => edit({ description: e.target.value })}
          className="mt-2 w-full bg-transparent font-mono text-xs max-md:text-md text-muted-foreground outline-none placeholder:text-muted-foreground/60"
        />
        <div className="relative mt-8 min-h-48 flex-1">
          {noPrompt && (
            <p className="pointer-events-none absolute top-0 text-muted-foreground/60">
              Qué tiene que hacer el Agente
            </p>
          )}
          <Editor
            label="Prompt del skill"
            content={doc}
            onChange={(next) => edit({ prompt: docToMarkdown(next) })}
          />
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-center pt-3 font-mono text-xs text-muted-foreground">
        <span className={dirty && (error || saveError) ? "text-destructive" : undefined}>
          autosave activado · {saveStatus(skill, checked, saveError)}
        </span>
      </div>
    </div>
  )
}
