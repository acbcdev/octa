import { useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { store, type Store } from "@/core/store"
import { BUILTIN_SKILLS, type EffectiveSkill } from "@/core/agent/skills"
import { SKILLS_KEY, useSkills } from "@/agent/use-skills"

export type SkillDraft = Pick<EffectiveSkill, "name" | "description" | "prompt">

// Skill abierto en el modo grande. `key` es estable mientras la nota vive (renombrar un propio no
// la remonta); `v` sube solo cuando el prompt cambia por fuera (Restaurar) y fuerza el remonte.
// `skill` es el último estado confirmado por el Store.
export type OpenSkill = { key: string; v: number; skill: EffectiveSkill }

const NEW_SKILL: EffectiveSkill = { name: "", description: "", prompt: "", builtin: false }

// Supabase tira PostgrestError (objeto plano, no Error): sin `.message` el toast diría
// "[object Object]" y taparía, por ejemplo, un 404 por migración sin aplicar.
function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message
  if (e && typeof e === "object" && "message" in e) {
    return String((e as { message: unknown }).message)
  }
  return String(e)
}

// Controlador de persistencia del editor de Skills (ADR 0028): cola serializada de guardados
// concurrentes, mapa de ids de cliente al crear, traducción de errores de persistencia,
// invalidación de cache y transiciones built-in / override / restaurar a fábrica.
export function useSkillEditor(skillsStore: Store["skills"] = store.skills) {
  const skills = useSkills(skillsStore)
  const qc = useQueryClient()
  const [open, setOpen] = useState<OpenSkill | null>(null)
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({})
  // Id de la fila del Store asociada a cada nota abierta (ausente = todavía no existe fila).
  const ids = useRef(new Map<string, string>())
  // Cola liviana: serializa saves en vuelo mientras el primer insert todavía no devolvió su `id`.
  const chain = useRef<Promise<void> | null>(null)
  const nextId = useRef(0)

  const clearError = (key: string) => {
    setSaveErrors((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  const enqueue = (key: string, job: () => Promise<void>) => {
    const run = (chain.current ?? Promise.resolve())
      .then(async () => {
        clearError(key)
        await job()
      })
      .catch((e) => {
        const msg = errorMessage(e)
        toast.error(msg)
        setSaveErrors((prev) => ({ ...prev, [key]: msg }))
      })
    chain.current = run
    return run
  }

  const show = (key: string, skill: EffectiveSkill) => {
    if (skill.id) ids.current.set(key, skill.id)
    setOpen({ key, v: 0, skill })
  }

  const openSkill = (skill: EffectiveSkill) => show(skill.name, skill)

  const openNew = () => {
    const id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : String(++nextId.current)
    show(`new-${id}`, NEW_SKILL)
  }

  const close = () => setOpen(null)

  const save = (key: string, d: SkillDraft) =>
    enqueue(key, async () => {
      const saved = await skillsStore.save({
        id: ids.current.get(key),
        name: d.name,
        description: d.description.trim(),
        prompt: d.prompt.trim(),
      })
      ids.current.set(key, saved.id)
      void qc.invalidateQueries({ queryKey: SKILLS_KEY })
      // Si el usuario ya abrió otro skill, este resultado no le toca.
      setOpen((o) =>
        o?.key === key
          ? {
              ...o,
              skill: {
                id: saved.id,
                name: saved.name,
                description: saved.description,
                prompt: saved.prompt,
                builtin: o.skill.builtin,
              },
            }
          : o,
      )
    })

  // Propio → se borra. Built-in → se borra el override y vuelve el de fábrica. Un nuevo que nunca
  // se guardó no tiene fila: solo se cierra.
  const remove = (key: string) =>
    enqueue(key, async () => {
      const id = ids.current.get(key)
      if (id) {
        await skillsStore.remove(id)
        ids.current.delete(key)
        void qc.invalidateQueries({ queryKey: SKILLS_KEY })
      }
      setOpen((o) => {
        if (o?.key !== key) return o
        const factory = o.skill.builtin
          ? BUILTIN_SKILLS.find((b) => b.name === o.skill.name)
          : undefined
        return factory ? { ...o, skill: { ...factory, builtin: true }, v: o.v + 1 } : null
      })
    })

  return {
    skills,
    open,
    saveError: open ? (saveErrors[open.key] ?? null) : null,
    openSkill,
    openNew,
    close,
    save,
    remove,
    clearError,
  }
}
