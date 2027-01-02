import type { AgentTool } from "@/core/agent/tool"
import { flashcardsTools } from "@/flashcards/flashcards.tools"
import { habitsTools } from "@/habits/habits.tools"
import { notebooksTools } from "@/notebooks/notebooks.tools"
import { notesTools } from "@/notes/notes.tools"
import { TOOLS } from "./tools.ts"

type JsonProp = { type?: string; enum?: readonly string[]; items?: JsonObjectSchema }
type JsonObjectSchema = {
  properties: Record<string, JsonProp>
  required?: readonly string[]
}

const DOMAIN_TOOLS: AgentTool[] = [...notebooksTools, ...notesTools, ...flashcardsTools, ...habitsTools]
const ENTITIES = ["notebook", "note", "flashcard", "habit"] as const

type FieldValidator = (key: string, value: unknown) => void

const ISO_DAY_RE = /^\d{4}-\d{2}-\d{2}$/

const assertNonEmptyString: FieldValidator = (key, value) => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${key} inválido: se esperaba string no vacío`)
  }
}

const assertNonNegativeNumber: FieldValidator = (key, value) => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`${key} inválido: se esperaba número finito >= 0`)
  }
}

// `query` in `find_notes` is intentionally NOT listed here: ticket 01 and `notes.tools.ts`
// define omitted or empty/whitespace `query` as list mode; non-string `query` is still rejected
// by TYPE_VALIDATORS.string.
const FIELD_VALIDATORS: Record<string, FieldValidator> = {
  day: (_key, value) => {
    if (typeof value !== "string" || !isRealIsoDay(value)) {
      throw new Error(`day inválido: se esperaba YYYY-MM-DD con fecha calendario real`)
    }
  },
  amount: assertNonNegativeNumber,
  target: assertNonNegativeNumber,
  limit: (_key, value) => {
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      !Number.isInteger(value) ||
      value < 1
    ) {
      throw new Error(`limit inválido: se esperaba entero finito >= 1`)
    }
  },
  offset: (_key, value) => {
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      !Number.isInteger(value) ||
      value < 0
    ) {
      throw new Error(`offset inválido: se esperaba entero finito >= 0`)
    }
  },
  title: assertNonEmptyString,
  question: assertNonEmptyString,
  answer: assertNonEmptyString,
  name: assertNonEmptyString,
  id: assertNonEmptyString,
  notebook_id: assertNonEmptyString,
  habit_id: assertNonEmptyString,
}

const TYPE_VALIDATORS: Record<string, FieldValidator> = {
  string: (key, value) => {
    if (typeof value !== "string") {
      throw new Error(`${key} inválido: se esperaba string`)
    }
  },
  number: (key, value) => {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new Error(`${key} inválido: se esperaba número finito`)
    }
  },
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isRealIsoDay(value: string): boolean {
  if (!ISO_DAY_RE.test(value)) return false
  const [year, month, day] = value.split("-").map(Number)
  const d = new Date(Date.UTC(year, month - 1, day))
  return d.getUTCFullYear() === year && d.getUTCMonth() + 1 === month && d.getUTCDate() === day
}

function schemaFor(
  toolName: string,
  args: Record<string, unknown>,
): {
  schema: JsonObjectSchema
  checkKeys: string[]
  label: string
} {
  if (toolName === "create" || toolName === "update") {
    const entity = args.entity
    if (typeof entity !== "string" || !(ENTITIES as readonly string[]).includes(entity)) {
      throw new Error(`entity inválida: ${JSON.stringify(entity)}. Válidas: ${ENTITIES.join(", ")}`)
    }
    const domainTool = DOMAIN_TOOLS.find((t) => t.name === `${toolName}_${entity}`)
    if (!domainTool) {
      throw new Error(`No existe schema para ${toolName}_${entity}`)
    }
    const schema = domainTool.schema as unknown as JsonObjectSchema
    const checkKeys = Object.keys(args).filter((k) => k !== "entity")
    return { schema, checkKeys, label: entity }
  }

  const tool = TOOLS.get(toolName)
  if (!tool) throw new Error(`Tool desconocida: ${toolName}`)
  const schema = tool.schema as unknown as JsonObjectSchema
  return { schema, checkKeys: Object.keys(args), label: toolName }
}

// Una lista de objetos, p. ej. el lote de `import_operations`: el error dice qué fila falló.
function validateRows(key: string, value: unknown, items: JsonObjectSchema): void {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${key} inválido: se esperaba una lista no vacía`)
  }
  value.forEach((row, i) => {
    try {
      if (!isPlainObject(row)) throw new Error("se esperaba un objeto")
      validateObject("la fila", items, row, Object.keys(row))
    } catch (e) {
      throw new Error(
        `${key}, fila ${i + 1}: ${(e as Error).message}. No se guardó ninguna fila.`,
        { cause: e },
      )
    }
  })
}

function validateField(key: string, value: unknown, prop: JsonProp | undefined): void {
  if (value === undefined) return

  if (prop?.items) return validateRows(key, value, prop.items)

  if (prop?.enum) {
    if (typeof value !== "string" || !prop.enum.includes(value)) {
      throw new Error(`Valor inválido para ${key}. Válidos: ${prop.enum.join(", ")}`)
    }
    return
  }

  const validator = Object.hasOwn(FIELD_VALIDATORS, key)
    ? FIELD_VALIDATORS[key]
    : prop?.type && Object.hasOwn(TYPE_VALIDATORS, prop.type)
      ? TYPE_VALIDATORS[prop.type]
      : undefined
  validator?.(key, value)
}

export function validateToolArgs(toolName: string, rawArgs: unknown): Record<string, unknown> {
  const input = rawArgs === undefined ? {} : rawArgs
  if (!isPlainObject(input)) {
    throw new Error("Los argumentos deben ser un objeto JSON")
  }

  const { schema, checkKeys, label } = schemaFor(toolName, input)
  validateObject(label, schema, input, checkKeys)

  return input
}

function validateObject(
  label: string,
  schema: JsonObjectSchema,
  input: Record<string, unknown>,
  checkKeys: string[],
): void {
  const unknown = checkKeys.filter((k) => !Object.hasOwn(schema.properties, k))
  if (unknown.length > 0) {
    const valid = Object.keys(schema.properties)
    throw new Error(
      `${label} no acepta: ${unknown.join(", ")}. Válidos: ${valid.length ? valid.join(", ") : "(ninguno)"}`,
    )
  }

  const missing = (schema.required ?? []).filter((k) => input[k] === undefined)
  if (missing.length > 0) {
    throw new Error(`${label} requiere: ${missing.join(", ")}`)
  }

  for (const key of checkKeys) {
    validateField(key, input[key], schema.properties[key])
  }
}
