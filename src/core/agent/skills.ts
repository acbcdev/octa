import type { SkillRow } from "@/core/types/database"

// Skill (ADR 0028): instrucción con nombre que el usuario invoca con `/nombre`. Los built-ins
// viven acá; el Store guarda solo los overrides (misma `name`) y los creados.
export type Skill = { name: string; description: string; prompt: string }

// Un Skill de la lista efectiva. `id` = la fila del Store que lo respalda (override o creado);
// un built-in intacto no tiene fila.
export type EffectiveSkill = Skill & { builtin: boolean; id?: string }

export const isEdited = (s: EffectiveSkill) => s.builtin && !!s.id

export const BUILTIN_SKILLS: Skill[] = [
  {
    name: "resumir",
    description: "Una nota o notebook",
    prompt:
      "Resumí el contenido que te indico (adjunto o abierto) en pocos puntos claros. Cada punto sale del texto: conservá los datos concretos (nombres, fechas, cifras) tal como están.",
  },
  {
    name: "explicar",
    description: "Explicame algo con simpleza",
    prompt: "Explicame el tema o el texto que te indico de forma simple, con un ejemplo corto.",
  },
  {
    name: "flashcards",
    description: "Generar flashcards de una nota o notebook",
    prompt:
      "Generá flashcards del contenido que te indico (adjunto, abierto o buscado con find_notes; leé las notas enteras con read_note). Si no te indico nada, preguntame de qué. Antes mirá find_flashcards y no repitas. Entre 3 y 10 por nota, solo de lo que vale recordar: una idea por tarjeta, una pregunta concreta que se entienda sin ver la nota, y una respuesta de una o dos frases. Todo sale del texto. Creá cada una con create (entity flashcard), todas en el mismo paso.",
  },
  {
    name: "habitos",
    description: "Feedback de cómo te va",
    prompt:
      "Hacé un review de mis hábitos con los datos de get_habits: cómo me viene yendo con cada uno (rachas, constancia, qué mejoró o empeoró). Destacá lo que va bien, señalá dónde estoy flojo con honestidad, y cerrá con un consejo concreto para la próxima semana.",
  },
  {
    name: "mejorar",
    description: "Mejorar el texto de una nota",
    prompt: `Improve the given note: easy to read, well structured. Steps in order:
1. Classify (internal, never write it in the note): topic (history, concept, book) or personal (meeting, tasks, journal, own ideas). Unsure → personal.
2. Clean: cut filler, repetition, sentences without value, and hooks aimed at a viewer or reader (invitations to comment, rhetorical questions). Keep analogies and examples that explain the concept; keep how things chain or combine.
3. Enrich: only sparse topic notes. Well-established context; no exact figures, quotes or uncertain fine-grained dates. Examples allowed only if they add value: each one clarifies a concept, shows a case or contrast the text can't, never decoration or filler. No value → omit. Personal: never add facts or examples.
4. Structure: default is connected prose: paragraphs that say why and how ideas relate. Headings only to split distinct topics, and only with 3+ topics; short note → no headings. Lists only for 3+ parallel, independent items; steps in order → numbered (\`1.\`); comparing items across 2+ different attributes with 3+ rows → table (otherwise a sentence). A format never repeats what the text next to it already says. Never a list of 1-2 items, never bullets that are fragments of one paragraph. Short and complete → stays short.
5. Accents: emoji only at the start of headings and callouts, each one different and tied to that section's meaning (never the same emoji on every heading); none fits → none. Always real markdown: headings with \`##\`/\`###\` (not bold lines), lists with \`- \`; emoji goes after the marker, never replaces it (\`## 📈 Title\`). Max 1 per line, never mid-sentence. Callouts for key ideas, tips or warnings, only if they add something the previous sentence doesn't say (else omit): \`> [!TIP]\` (or NOTE, WARNING) alone on its line, content on following \`>\` lines. Bold only key terms. Keep existing emojis.
Images (\`![alt](url)\`), links and embeds are content, never filler: keep every one, in its place, each image alone on its own line, copying each URL character by character. Keep author's voice and the note's language; English terms stay untranslated. Edit with update (entity note). Personal note with gaps → flag in 1 line, never invent.`,
  },
]

// Built-ins con el override aplicado (en su posición) + los creados por el usuario.
export function effectiveSkills(rows: SkillRow[]): EffectiveSkill[] {
  const byName = new Map(rows.map((r) => [r.name, r]))
  const builtinNames = new Set(BUILTIN_SKILLS.map((s) => s.name))
  const fromBuiltin = BUILTIN_SKILLS.map((b): EffectiveSkill => {
    const o = byName.get(b.name)
    return o
      ? { name: o.name, description: o.description, prompt: o.prompt, builtin: true, id: o.id }
      : { ...b, builtin: true }
  })
  const created = rows
    .filter((r) => !builtinNames.has(r.name))
    .map((r): EffectiveSkill => ({
      name: r.name,
      description: r.description,
      prompt: r.prompt,
      builtin: false,
      id: r.id,
    }))
  return [...fromBuiltin, ...created]
}

export const SKILL_NAME = /^[a-z0-9-]+$/
const SKILL_CALL = new RegExp(`^\\/(${SKILL_NAME.source.slice(1, -1)})(?:\\s+([\\s\\S]*))?$`)

// `/nombre args`. null = no empieza con `/skill` conocido → se envía como texto normal.
export function matchSkill(text: string, skills: Skill[]) {
  const m = SKILL_CALL.exec(text.trim())
  const skill = m && skills.find((s) => s.name === m[1])
  return skill ? { skill, args: (m[2] ?? "").trim() } : null
}

// Mensaje de error para el formulario, o null si el nombre sirve. `taken` = los demás nombres.
export function skillNameError(name: string, taken: string[]) {
  if (!name) return "Poné un nombre"
  if (!SKILL_NAME.test(name)) return "Solo minúsculas, números y guiones"
  if (taken.includes(name)) return "Ya existe un skill con ese nombre"
  return null
}
