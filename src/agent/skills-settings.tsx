import { ChevronRight, Minimize2, Plus } from "lucide-react"
import { useKey } from "@/core/hooks/use-key"
import { isFloatingMenuOpen } from "@/core/hooks/use-safe-hotkeys"
import { Badge } from "@/core/ui/badge"
import { Button } from "@/core/ui/button"
import { isEdited, type EffectiveSkill } from "@/core/agent/skills"
import { useSkillEditor } from "@/agent/use-skill-editor"
import { SkillIndex } from "@/agent/skill-index"
import { SkillNote } from "@/agent/skill-note"
import { Group } from "@/settings/ui"

// CRUD de Skills en los ajustes de AI (ADR 0028). La lista vive en Ajustes; abrir un skill lo
// muestra "en grande" sobre todo el diálogo, con la estructura del notebook (índice + nota con
// autosave). Toda la persistencia vive en `useSkillEditor`.
export function SkillsSettings() {
  const { skills, open, saveError, openSkill, openNew, close, save, remove, clearError } =
    useSkillEditor()

  // Esc en el modo grande sale del modo grande, no cierra Ajustes. Radix escucha Esc en `document`
  // (captura); un listener en `window` (captura) corre antes y corta la propagación. Si hay un
  // menú o popover flotante abierto (el ···, el menú slash, el bubble) Esc es de ellos.
  useKey(
    (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return
      if (isFloatingMenuOpen()) return
      e.stopPropagation()
      close()
    },
    { capture: true, enabled: open !== null },
  )

  const own = skills.filter((s) => !s.builtin)
  const row = (s: EffectiveSkill) => (
    <button
      key={s.name}
      type="button"
      onClick={() => openSkill(s)}
      className="group flex w-full items-center gap-3 py-3.5 text-left"
    >
      <span className="font-mono text-sm font-medium">/{s.name}</span>
      {isEdited(s) && <Badge>Editado</Badge>}
      <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{s.description}</span>
      <ChevronRight className="text-muted-foreground transition-transform duration-150 ease-out group-hover:translate-x-0.5" />
    </button>
  )

  return (
    <div className="flex flex-col gap-8">
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={openNew}>
          <Plus /> Nuevo
        </Button>
      </div>
      <Group title="De fábrica">{skills.filter((s) => s.builtin).map(row)}</Group>
      {own.length > 0 && <Group title="Propios">{own.map(row)}</Group>}
      {open && (
        // `absolute inset-0` se ancla al DialogContent de Ajustes (fixed): cubre todo el diálogo.
        // Mismo radio y superficie que él, si no asoman las esquinas y el ring.
        <div className="absolute inset-0 z-20 flex overflow-hidden rounded-xl bg-popover animate-in fade-in-0 duration-150 max-md:pb-[env(safe-area-inset-bottom)] motion-reduce:animate-none">
          <Button variant="ghost" size="sm" className="absolute top-3 left-3 z-10" onClick={close}>
            <Minimize2 /> Ajustes
          </Button>
          <div className="flex min-w-0 flex-1 flex-col px-10 pt-8 pb-4">
            <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col">
              <SkillNote
                key={`${open.key}.${open.v}`}
                skill={open.skill}
                taken={skills.filter((o) => o.name !== open.skill.name).map((o) => o.name)}
                saveError={saveError}
                onClearError={() => clearError(open.key)}
                onSave={(d) => void save(open.key, d)}
                onRemove={() => void remove(open.key)}
              />
            </div>
          </div>
          <SkillIndex
            className="w-72 shrink-0 border-l p-3"
            // El nuevo todavía no está en la lista: se muestra aparte hasta que se guarda.
            skills={
              skills.some((s) => s.name === open.skill.name) ? skills : [...skills, open.skill]
            }
            active={open.skill.name}
            onSelect={openSkill}
            onNew={openNew}
          />
        </div>
      )}
    </div>
  )
}
