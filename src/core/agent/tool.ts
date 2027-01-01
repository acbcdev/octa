import type { Note } from "@/core/types/database"
import type { Snapshot, Writable, WriteInput } from "@/core/store/types"

// La ÚNICA ventana de datos del Agente. Las tools leen por acá y nunca tocan `Store` directo:
// es el overlay de Borradores (`drafts.ts`) — las lecturas del turno ven lo ya propuesto.
export type AgentView = {
  snapshot(): Promise<Snapshot>
  note(id: string): Promise<Note>
  // Ids tocados por Ops aún sin aprobar: las lecturas los marcan `pendiente="si"` para que el
  // modelo no confunda un borrador con algo ya guardado.
  pending(): ReadonlySet<string>
}

export type ToolContext = { view: AgentView; now: Date }

// Una operación propuesta, lista para `store.save`. `before` = los mismos campos que toca `after`
// con su valor previo (null = creación). Deshacer = re-aplicar `before` (ticket 09), sin que el
// núcleo sepa de la tool que la produjo.
// Lo que el Agente puede proponer. Inversiones, Metas y Gastos, entre otros, todavía no.
export type Proposable = Exclude<
  Writable,
  | "assets"
  | "operations"
  | "saved_items"
  | "due_items"
  | "goals"
  | "goal_log"
  | "accounts"
  | "movements"
>

export type Op<E extends Proposable = Proposable> = {
  entity: E
  // Una línea para la card ("Crear nota «X»"); también es lo que el modelo lee como resultado.
  label: string
  before: WriteInput[E] | null
  after: WriteInput[E]
}

// Borrar es una edición de `deleted_at` (ADR 0002).
export const isDelete = (op: Op) => !!(op.after as { deleted_at?: string | null }).deleted_at

// `read` nunca pide aprobación. `safe` = aditiva (crear, loguear); `unsafe` = pisa algo existente.
// El nivel de aprobación (ticket 06) decide con esto; hoy todo escribe vía Propuesta.
export type ToolRisk = "read" | "safe" | "unsafe"

type ToolBase = {
  name: string
  description: string
  // JSON Schema plano (se envuelve con `jsonSchema()`, sin zod).
  schema: Record<string, unknown>
}

// Un módulo de dominio exporta `AgentTool[]` (`<módulo>.tools.ts`); el núcleo no sabe de módulos.
// `run` devuelve texto ya envuelto como dato (`asData`): es lo que el modelo lee.
export type ReadTool<A = Record<string, unknown>> = ToolBase & {
  risk: "read"
  run(args: A, ctx: ToolContext): Promise<string>
}

// Una escritura no escribe: `plan` calcula la Op contra la vista con Borradores. Tira Error si los
// args no cuadran (id inexistente…): el modelo lo ve como resultado de la tool.
export type WriteTool<A = Record<string, unknown>> = ToolBase & {
  risk: "safe" | "unsafe"
  plan(args: A, ctx: ToolContext): Promise<Op>
}

export type AgentTool<A = Record<string, unknown>> = ReadTool<A> | WriteTool<A>
