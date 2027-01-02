import { asData } from "@/core/agent/prompt"
import type { AgentTool, AgentView } from "@/core/agent/tool"
import { mapConcurrent } from "@/core/lib/map-concurrent"
import { docToMarkdown, markdownToDoc } from "@/core/lib/tiptap-markdown"
import type { NoteInput } from "@/core/store/types"
import { flashcards } from "@/flashcards/flashcards"
import { page, pagingProps } from "@/notes/notes.tools"

const KIND = "flashcard"

async function readCard(view: AgentView, id: string) {
  const card = await view.note(id)
  if (card.kind !== KIND) throw new Error(`No existe la flashcard ${id}`)
  return card
}

const required = (key: string, value: unknown) => {
  const text = typeof value === "string" ? value.trim() : ""
  if (!text) throw new Error(`${key} no puede estar vacío`)
  return text
}

// Una Flashcard es una nota con otro `kind` (ADR 0010): el modelo ve pregunta y respuesta.
export const flashcardsTools: AgentTool[] = [
  {
    name: "find_flashcards",
    description:
      "Lista las flashcards con su pregunta y su respuesta, las más nuevas primero. Con query, las que lo tienen en la pregunta. `toca_hoy` = está para repasar hoy. Usala antes de crear para no repetir.",
    schema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Texto a buscar en la pregunta. Omitilo para todas.",
        },
        ...pagingProps,
      },
      additionalProperties: false,
    },
    risk: "read",
    async run(args, { view, now }) {
      const { all, due } = flashcards(await view.snapshot(), now)
      const q = typeof args.query === "string" ? args.query.trim().toLowerCase() : ""
      const hits = all.filter((c) => c.title.toLowerCase().includes(q))
      const today = new Set(due.map((c) => c.id))
      const pending = view.pending()
      const { text, shown } = page("Flashcards", hits, args)
      const rows = await mapConcurrent(shown, 8, async (c) =>
        asData(
          "flashcard",
          {
            id: c.id,
            pregunta: c.title,
            toca_hoy: today.has(c.id) ? "si" : null,
            pendiente: pending.has(c.id) ? "si" : null,
          },
          docToMarkdown((await view.note(c.id)).content),
        ),
      )
      return text(rows)
    },
  },
  {
    name: "create_flashcard",
    description:
      "Propone crear una flashcard: una pregunta y su respuesta en Markdown. Devuelve su id.",
    schema: {
      type: "object",
      properties: {
        question: { type: "string", description: "Una sola pregunta concreta" },
        answer: { type: "string", description: "Respuesta corta, en Markdown" },
      },
      required: ["question", "answer"],
      additionalProperties: false,
    },
    risk: "safe",
    async plan(args) {
      const after: NoteInput = {
        id: crypto.randomUUID(),
        kind: KIND,
        title: required("question", args.question),
        content: markdownToDoc(required("answer", args.answer)),
      }
      return {
        entity: "notes",
        label: `Crear flashcard «${after.title}» (id ${after.id})`,
        before: null,
        after,
      }
    },
  },
  {
    name: "update_flashcard",
    description:
      "Propone editar una flashcard. `answer` REEMPLAZA la respuesta entera (Markdown). Solo se tocan los campos que pasás.",
    schema: {
      type: "object",
      properties: {
        id: { type: "string" },
        question: { type: "string" },
        answer: { type: "string" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    risk: "unsafe",
    async plan(args, { view }) {
      const card = await readCard(view, args.id as string)
      // `kind` no cambia: viaja para que la Propuesta diga que es una flashcard.
      const after: NoteInput = { id: card.id, kind: KIND }
      const before: NoteInput = { id: card.id, kind: KIND }
      if (args.question !== undefined) {
        after.title = required("question", args.question)
        before.title = card.title
      }
      if (args.answer !== undefined) {
        after.content = markdownToDoc(required("answer", args.answer))
        before.content = card.content
      }
      return { entity: "notes", label: `Editar flashcard «${card.title}»`, before, after }
    },
  },
]
