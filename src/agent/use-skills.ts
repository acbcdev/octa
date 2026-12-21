import { useQuery } from "@tanstack/react-query"
import { store, type Store } from "@/core/store"
import { effectiveSkills, type EffectiveSkill } from "@/core/agent/skills"

export const SKILLS_KEY = ["skills"]

// La lista efectiva (built-ins con overrides + creados). Mientras carga, los built-ins: el menú
// `/` y el estado vacío nunca quedan vacíos. Una sola fuente para ambos y para el envío.
export function useSkills(skillsStore: Store["skills"] = store.skills): EffectiveSkill[] {
  const { data } = useQuery({
    queryKey: SKILLS_KEY,
    queryFn: async () => effectiveSkills(await skillsStore.list()),
  })
  return data ?? effectiveSkills([])
}
