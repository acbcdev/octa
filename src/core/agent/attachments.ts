import type { ModelMessage } from "ai"
import type { Caps } from "@/core/agent/capabilities"
import { asData } from "@/core/agent/prompt"
import { docToMarkdown } from "@/core/lib/tiptap-markdown"
import { habitState, notebookNotes } from "@/core/store/derive"
import type { Store } from "@/core/store/types"

// Adjuntos del `+` del composer (ticket 07): efímeros, viven en el hilo (el mensaje del usuario),
// nunca se guardan. Todo texto entra envuelto como DATO; las imágenes van como parte de imagen.
export type Attachment =
  | {
      kind: "text"
      tag: string
      attrs: Record<string, string | number | null>
      body: string
    }
  | { kind: "image"; name: string; mediaType: string; data: string } // data = base64

export type ContextRef = { kind: "nota" | "notebook" | "habito"; id: string }
export const ALL_HABITS: ContextRef = { kind: "habito", id: "*" }
export const contextRefKey = (r: ContextRef) => `${r.kind}:${r.id}`

// Desconocido = capaz: solo un `vision: false` explícito (ticket 08) deshabilita las imágenes.
export function supportsVision(caps?: Caps) {
  return caps?.vision !== false
}

// Un Skill invocado viaja como INSTRUCCIÓN del turno (segunda parte del mensaje), no como DATO:
// es texto del propio usuario. El `text` original (`/nombre args`) queda primero para mostrarlo.
const SKILL_TAG = "skill"

// Una imagen no se mide por sus chars en base64: ~1.6k tokens es lo típico.
const IMAGE_CHARS = 6_400

const SKILL_RE = new RegExp(`^<${SKILL_TAG} nombre="([^"]*)">`)
const IMAGE_HEADER_RE = /^<adjunto\b[^>]* tipo="imagen" \/>$/

export type UserMessageInfo = {
  text: string
  skillName: string | null
  skillInstruction: string | null
  attachmentCount: number
  textChars: number
  skillChars: number
  attachmentChars: number
}

export function userMessage(
  text: string,
  attachments: Attachment[] = [],
  skill?: { name: string; prompt: string; args: string },
): ModelMessage {
  if (attachments.length === 0 && !skill) return { role: "user", content: text }
  const instruction = skill
    ? [
        {
          type: "text" as const,
          text: asData(
            SKILL_TAG,
            { nombre: skill.name },
            skill.args ? `${skill.prompt}\n\nArgumentos: ${skill.args}` : skill.prompt,
          ),
        },
      ]
    : []
  const parts = attachments.flatMap((a) =>
    a.kind === "text"
      ? [{ type: "text" as const, text: asData(a.tag, a.attrs, a.body) }]
      : [
          {
            type: "text" as const,
            text: asData("adjunto", { nombre: a.name, tipo: "imagen" }),
          },
          { type: "file" as const, data: a.data, mediaType: a.mediaType },
        ],
  )
  return { role: "user", content: [{ type: "text", text }, ...instruction, ...parts] }
}

// Decodificador simétrico de `userMessage`: cada imagen (header `<adjunto tipo="imagen" />` + `file`)
// cuenta como 1 adjunto y suma el peso fijo `IMAGE_CHARS`.
export function inspectUserMessage(msg: ModelMessage): UserMessageInfo {
  if (typeof msg.content === "string") {
    return {
      text: msg.content,
      skillName: null,
      skillInstruction: null,
      attachmentCount: 0,
      textChars: msg.content.length,
      skillChars: 0,
      attachmentChars: 0,
    }
  }
  const parts = msg.content
  const first = parts[0]
  const text = first?.type === "text" ? first.text : ""
  let skillName: string | null = null
  let skillInstruction: string | null = null
  let attachmentCount = 0
  let skillChars = 0
  let attachmentChars = 0

  for (let i = 1; i < parts.length; i++) {
    const p = parts[i]
    if (p.type === "text") {
      const m = i === 1 ? SKILL_RE.exec(p.text) : null
      if (m) {
        skillName = m[1]
        skillInstruction = p.text
        skillChars += p.text.length
        continue
      }
      attachmentChars += p.text.length
      attachmentCount += 1
      const next = parts[i + 1]
      if (IMAGE_HEADER_RE.test(p.text) && (next?.type === "file" || next?.type === "image")) {
        attachmentChars += IMAGE_CHARS
        i += 1
      }
    } else if (p.type === "file" || p.type === "image") {
      attachmentCount += 1
      attachmentChars += IMAGE_CHARS
    }
  }

  return {
    text,
    skillName,
    skillInstruction,
    attachmentCount,
    textChars: text.length,
    skillChars,
    attachmentChars,
  }
}

// Referencia → contenido COMPLETO de ese turno (no un puntero): nota, notebook con todas sus
// notas, o hábito con su estado.
export async function resolveRef(
  store: Store,
  r: ContextRef,
  now = new Date(),
): Promise<Attachment> {
  if (r.kind === "nota") {
    const n = await store.note(r.id)
    return {
      kind: "text",
      tag: "nota",
      attrs: { id: n.id, titulo: n.title || "(sin título)" },
      body: docToMarkdown(n.content),
    }
  }
  const snap = await store.snapshot()
  if (r.kind === "notebook") {
    const nb = snap.notebooks.find((x) => x.id === r.id)
    const notes = await Promise.all(notebookNotes(snap, r.id).map((n) => store.note(n.id)))
    return {
      kind: "text",
      tag: "notebook",
      attrs: { id: r.id, nombre: nb?.name ?? "" },
      body: notes
        .map((n) => `# ${n.title || "(sin título)"}\n\n${docToMarkdown(n.content)}`)
        .join("\n\n"),
    }
  }
  if (r.kind === "habito" && r.id === "*") {
    const lines = snap.habits.map((h) => {
      const s = habitState(snap, h.id, now)
      return `${h.name} (id ${h.id}) · ${h.kind} ${h.metric} · meta ${h.target}/${h.period} · hoy ${s?.today ?? 0} · racha ${s?.streak ?? 0} · cumple ${s?.met ? "si" : "no"}`
    })
    return { kind: "text", tag: "habitos", attrs: { total: lines.length }, body: lines.join("\n") }
  }
  const h = snap.habits.find((x) => x.id === r.id)
  const s = habitState(snap, r.id, now)
  return {
    kind: "text",
    tag: "habito",
    attrs: {
      id: r.id,
      nombre: h?.name ?? "",
      tipo: h?.kind ?? null,
      metrica: h?.metric ?? null,
      meta: h?.target ?? null,
      periodo: h?.period ?? null,
      hoy: s?.today ?? 0,
      racha: s?.streak ?? 0,
      cumple: s?.met ? "si" : "no",
    },
    body: "",
  }
}

const TEXT_EXT =
  /\.(md|txt|csv|json|ya?ml|toml|xml|html?|css|[cm]?[jt]sx?|py|rb|go|rs|java|kt|swift|c|h|cpp|sh|sql)$/i

// PDF y binarios quedan fuera: solo texto plano / código.
export const isTextFile = (f: File) => f.type.startsWith("text/") || TEXT_EXT.test(f.name)

export async function readFile(f: File): Promise<Attachment> {
  if (f.type.startsWith("image/")) {
    const data = await new Promise<string>((ok, fail) => {
      const r = new FileReader()
      r.addEventListener("load", () => ok((r.result as string).split(",")[1] ?? ""))
      r.addEventListener("error", () => fail(r.error))
      r.readAsDataURL(f)
    })
    return { kind: "image", name: f.name, mediaType: f.type, data }
  }
  if (!isTextFile(f))
    throw new Error(`"${f.name}": solo acepto imágenes y archivos de texto (PDF no).`)
  return {
    kind: "text",
    tag: "archivo",
    attrs: { nombre: f.name },
    body: await f.text(),
  }
}

export type Picked = { label: string; attachment: Attachment; ref?: ContextRef }

// Adjunto → clave `kind:id` de `rankContext`, para no volver a ofrecer lo ya adjuntado.
export const takenKeys = (picked: Picked[]) =>
  picked.flatMap((p) => (p.ref ? [contextRefKey(p.ref)] : []))

// Un chip por referencia: re-elegir la misma no la duplica.
export const addPicked = <T extends Picked>(list: T[], p: T): T[] =>
  list.some((x) =>
    x.ref && p.ref
      ? contextRefKey(x.ref) === contextRefKey(p.ref)
      : x.label === p.label && JSON.stringify(x.attachment) === JSON.stringify(p.attachment),
  )
    ? list
    : [...list, p]

// `@` tras inicio o espacio, hasta el caret. `start` = índice del `@`.
export function findMention(text: string, caret: number) {
  const m = /(^|\s)@(\S*)$/.exec(text.slice(0, caret))
  return m ? { query: m[2], start: caret - m[2].length - 1 } : null
}
