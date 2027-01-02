import type { AgentTool, WriteTool } from "@/core/agent/tool"
import type { NoteInput } from "@/core/store/types"
import { flashcardsTools } from "@/flashcards/flashcards.tools"
import { habitsTools } from "@/habits/habits.tools"
import { notebooksTools } from "@/notebooks/notebooks.tools"
import { notesTools } from "@/notes/notes.tools"

// Único lugar que conoce a los módulos de dominio: imports estáticos, sin registry global ni
// side-effects de import. Un módulo nuevo = una línea acá.
const domain: AgentTool[] = [...notebooksTools, ...notesTools, ...flashcardsTools, ...habitsTools]

const ENTITIES = ["notebook", "note", "flashcard", "habit"] as const
type Schema = { properties: Record<string, unknown>; required?: string[] }

// Al modelo le exponemos `create` / `update` + `entity` en vez de 8 tools casi idénticas. Las tools
// de dominio `<acción>_<entity>` siguen siendo la fuente de verdad: de sus schemas salen los campos
// válidos y los requeridos, y la fachada solo despacha. `risk` es fijo por acción (create = safe,
// update = unsafe), así que el nivel de aprobación no necesita saber de args.
// Campo ajeno o faltante = Error (el modelo lo lee como resultado de la tool y reintenta): nada se
// propone ni se aplica a medias.
function facade(action: "create" | "update", risk: "safe" | "unsafe", intro: string): WriteTool {
  const byEntity = Object.fromEntries(
    ENTITIES.map((e) => {
      const t = domain.find((x) => x.name === `${action}_${e}`) as WriteTool
      return [e, { tool: t, schema: t.schema as Schema }]
    }),
  )
  const fieldsOf = (e: string) => Object.keys(byEntity[e].schema.properties)
  return {
    name: action,
    description: `${intro} Campos por entity: ${ENTITIES.map((e) => `${e} (${fieldsOf(e).join(", ")})`).join("; ")}.`,
    risk,
    schema: {
      type: "object",
      properties: {
        entity: { enum: ENTITIES },
        ...Object.assign({}, ...ENTITIES.map((e) => byEntity[e].schema.properties)),
      },
      required: action === "update" ? ["entity", "id"] : ["entity"],
      additionalProperties: false,
    },
    async plan({ entity, ...rest }, ctx) {
      const hit = byEntity[entity as string]
      if (!hit) throw new Error(`entity inválida «${entity}». Válidas: ${ENTITIES.join(", ")}`)
      const valid = fieldsOf(entity as string)
      const bad = Object.keys(rest).filter((k) => !Object.hasOwn(hit.schema.properties, k))
      if (bad.length)
        throw new Error(`${entity} no acepta: ${bad.join(", ")}. Válidos: ${valid.join(", ")}`)
      const missing = (hit.schema.required ?? []).filter((k) => rest[k] === undefined)
      if (missing.length) throw new Error(`${entity} requiere: ${missing.join(", ")}`)
      return hit.tool.plan(rest, ctx)
    },
  }
}

const DELETABLE = {
  notebook: { table: "notebooks", noun: "notebook" },
  note: { table: "notes", noun: "nota", kind: "note" },
  flashcard: { table: "notes", noun: "flashcard", kind: "flashcard" },
  habit: { table: "habits", noun: "hábito" },
} as const

// Borrado lógico (ADR 0002): es un UPDATE de `deleted_at`, así que viaja como cualquier edición y
// deshacer = re-aplicar `before`. El cast: los `*Input` no exponen `deleted_at` porque la UI borra
// con `store.softDelete`.
const deleteTool: WriteTool = {
  name: "delete",
  description:
    "Propone borrar un notebook, una nota, una flashcard o un hábito según `entity`, por id. Solo si el usuario lo pidió. Borrar un notebook no borra sus notas.",
  risk: "unsafe",
  schema: {
    type: "object",
    properties: { entity: { enum: ENTITIES }, id: { type: "string" } },
    required: ["entity", "id"],
    additionalProperties: false,
  },
  async plan({ entity, id }, { view, now }) {
    if (!Object.hasOwn(DELETABLE, entity as string))
      throw new Error(`entity inválida «${entity}». Válidas: ${ENTITIES.join(", ")}`)
    const { table, noun, ...only } = DELETABLE[entity as keyof typeof DELETABLE]
    const rows: { id: string; name?: string; title?: string; kind?: string }[] = (
      await view.snapshot()
    )[table]
    const row = rows.find((r) => r.id === id && (!("kind" in only) || r.kind === only.kind))
    if (!row) throw new Error(`No existe ${noun} con id ${id}`)
    return {
      entity: table,
      label: `Borrar ${noun} «${row.name ?? (row.title || "(sin título)")}» (id ${row.id})`,
      before: { id: row.id, deleted_at: null } as NoteInput,
      after: { id: row.id, deleted_at: now.toISOString() } as NoteInput,
    }
  },
}

export const agentTools: AgentTool[] = [
  ...domain.filter((t) => !/^(create|update)_/.test(t.name)),
  facade(
    "create",
    "safe",
    "Propone crear un notebook, una nota, una flashcard o un hábito según `entity`. Devuelve su id: el de un notebook sirve para crear notas adentro. Una flashcard por llamada; podés hacer varias en el mismo paso.",
  ),
  facade(
    "update",
    "unsafe",
    "Propone editar un notebook, nota, flashcard o hábito según `entity`; solo se tocan los campos que pasás. En note, `content` REEMPLAZA el cuerpo entero (Markdown): leé la nota con read_note y devolvé el texto completo con tu cambio. El formato que Markdown no conserva se pierde.",
  ),
  deleteTool,
]
