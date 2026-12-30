import type { TiptapDoc } from "@/core/types/database"

// Nombres de los nodos propios (Desplegable, Callout, Ecuación). Strings planos y no `X.name`:
// este módulo no importa tiptap (lo usan pantallas fuera del chunk lazy del editor).
export const NODE = {
  details: "details",
  detailsSummary: "detailsSummary",
  detailsContent: "detailsContent",
  callout: "callout",
  blockMath: "blockMath",
  inlineMath: "inlineMath",
} as const

// Serializa/parsea Markdown <-> documento Tiptap (JSON de StarterKit).
// ponytail: cubre solo los nodos que el editor habilita (StarterKit). Nodo nuevo en el editor
// (tabla, imagen) = agregar su caso en block()/parseBlocks(). No es CommonMark completo a propósito.

type Node = {
  type: string
  content?: Node[]
  text?: string
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  attrs?: Record<string, unknown>
}

function inline(nodes: Node[] = []): string {
  return nodes
    .map((n) => {
      if (n.type === "hardBreak") return "\n"
      // trim: con espacios en los bordes `$ x $` no cumple la regla pandoc y no vuelve a parsear.
      if (n.type === NODE.inlineMath) return `$${String(n.attrs?.latex ?? "").trim()}$`
      let t = n.text ?? ""
      for (const m of n.marks ?? []) {
        if (m.type === "bold") t = `**${t}**`
        else if (m.type === "italic") t = `*${t}*`
        else if (m.type === "code") t = `\`${t}\``
        else if (m.type === "strike") t = `~~${t}~~`
      }
      return t
    })
    .join("")
}

function list(node: Node, ordered: boolean): string {
  return (node.content ?? [])
    .map((item, i) => {
      const marker =
        item.type === "taskItem"
          ? `- [${item.attrs?.checked ? "x" : " "}] `
          : ordered
            ? `${i + 1}. `
            : "- "
      // Un listItem contiene bloques (normalmente un paragraph). Indento las líneas siguientes.
      const body = blocks(item.content ?? []).replace(/\n/g, "\n" + " ".repeat(marker.length))
      return marker + body
    })
    .join("\n")
}

function block(node: Node): string {
  switch (node.type) {
    case "paragraph":
      return inline(node.content)
    case "heading":
      return "#".repeat(Number(node.attrs?.level ?? 1)) + " " + inline(node.content)
    case "bulletList":
      return list(node, false)
    case "orderedList":
      return list(node, true)
    case "taskList":
      return list(node, false)
    case "codeBlock":
      return "```" + String(node.attrs?.language ?? "") + "\n" + inline(node.content) + "\n```"
    case "blockquote":
      return quote(blocks(node.content ?? []))
    // GFM alert: `> [!NOTE]` + contenido citado. Ver CALLOUT_RE en el parser.
    case NODE.callout:
      return quote(
        `[!${String(node.attrs?.kind ?? "note").toUpperCase()}]\n` + blocks(node.content ?? []),
      )
    // Desplegable: summary en bold + cuerpo debajo. Sin <details> (ADR 0018): no hay round-trip.
    case NODE.details: {
      const [summary, body] = node.content ?? []
      // Texto plano: las marks propias del título romperían el bold (`****x****`).
      const title = plainInline(summary?.content)
      return [title && `**${title}**`, blocks(body?.content ?? [])].filter(Boolean).join("\n\n")
    }
    case "horizontalRule":
      return "---"
    // `$$` en líneas propias: lo que Notion convierte en bloque al pegar (en una sola línea queda
    // inline), y markdownToDoc ya lo lee igual.
    case NODE.blockMath:
      return `$$\n${String(node.attrs?.latex ?? "")}\n$$`
    case "table":
      return tableToMarkdown(node)
    // width en el título (`"w=320"`). height no se serializa: se re-mide en onLoad.
    // Espacios y paréntesis del `src` se percent-encodean (equivalente como URL) para no romper el link.
    case "image": {
      const { src, alt, width } = node.attrs ?? {}
      const safeSrc = String(src ?? "").replace(/[\s()]/g, (c) =>
        encodeURIComponent(c).replace("(", "%28").replace(")", "%29"),
      )
      const safeAlt = String(alt ?? "").replace(/[[\]\n]/g, " ")
      return `![${safeAlt}](${safeSrc}${width ? ` "w=${width}"` : ""})`
    }
    default:
      return inline(node.content) // fallback: nodo desconocido → su texto
  }
}

function quote(text: string): string {
  return text
    .split("\n")
    .map((l) => "> " + l)
    .join("\n")
}

function blocks(nodes: Node[]): string {
  return nodes.map(block).join("\n\n")
}

// Texto de una celda (sus bloques, normalmente un paragraph) en una sola línea.
function cellText(cell: Node): string {
  return (cell.content ?? [])
    .map((b) => (b.type === "paragraph" ? inline(b.content) : (b.text ?? "")))
    .filter(Boolean)
    .join(" ")
}

// Serializa a GFM. La primera fila siempre sale como header — es como entran las tablas por
// paste/import; una tabla sin header se pierde el matiz, no el contenido.
function tableToMarkdown(table: Node): string {
  const rows = (table.content ?? []).map((row) => (row.content ?? []).map(cellText))
  const cols = Math.max(...rows.map((r) => r.length), 1)
  const line = (cells: string[]) => `| ${cells.map((c) => c.replace(/\|/g, "\\|")).join(" | ")} |`
  return [
    line(padRow(rows[0] ?? [], cols)),
    `| ${Array(cols).fill("---").join(" | ")} |`,
    ...rows.slice(1).map((r) => line(padRow(r, cols))),
  ].join("\n")
}

export function docToMarkdown(doc: TiptapDoc): string {
  return blocks((doc.content as Node[]) ?? [])
}

// "Copiar" de la nota → pensado para pegar en Notion, que solo convierte inline `$$x$$` (el `$x$`
// estándar le queda literal). El export .md sigue con `$x$`: es lo que leen Obsidian/GitHub/pandoc
// y lo que markdownToDoc re-importa (`$$x$$` a mitad de línea es texto, ver math.test).
export function docToNotionMarkdown(doc: TiptapDoc): string {
  const walk = (n: Node): Node =>
    n.type === NODE.inlineMath
      ? { type: "text", text: `$$${String(n.attrs?.latex ?? "").trim()}$$` }
      : n.content
        ? { ...n, content: n.content.map(walk) }
        : n
  return docToMarkdown(walk(doc as Node) as TiptapDoc)
}

// Ecuaciones (ADR 0018): el extracto muestra el LaTeX crudo, no desaparecen.
function plainInline(nodes: Node[] = []): string {
  return nodes.map((n) => n.text ?? String(n.attrs?.latex ?? "")).join("")
}

// Extracto sin formato (tarjetas de Repaso: note-card y flashcard-card): a diferencia de
// blocks(), separa bloques con un espacio en vez de "\n\n" y no aplica marks — pensado para
// una línea truncada por CSS o un texto plano sin estructura.
function plainBlock(node: Node): string {
  switch (node.type) {
    case "bulletList":
    case "orderedList":
      return (node.content ?? []).map((item) => plainBlocks(item.content ?? [])).join(" ")
    case "blockquote":
    case NODE.callout:
    case NODE.details:
    case NODE.detailsContent:
      return plainBlocks(node.content ?? [])
    // table/tableRow/tableHeader/tableCell se aplanan igual: cada nivel delega a plainBlocks.
    case "table":
    case "tableRow":
    case "tableHeader":
    case "tableCell":
      return plainBlocks(node.content ?? [])
    case NODE.blockMath:
      return String(node.attrs?.latex ?? "")
    default:
      return plainInline(node.content)
  }
}

function plainBlocks(nodes: Node[]): string {
  return nodes.map(plainBlock).filter(Boolean).join(" ")
}

export function docToPlainText(doc: TiptapDoc): string {
  return plainBlocks((doc.content as Node[]) ?? [])
}

// Último grupo = Ecuación inline con la regla de pandoc: sin espacio tras el `$` de apertura ni
// antes del cierre, sin dígito tras el cierre ("cuesta $5 y $10" queda texto). `$$` no abre.
const INLINE_RE =
  /`([^`]+)`|\*\*\*([^*]+)\*\*\*|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|\*([^*]+)\*|_([^_]+)_|(?<![\\$])\$([^\s$](?:[^$\n]*[^\s$])?)\$(?![\d$])/g

function parseInline(text: string): Node[] {
  const nodes: Node[] = []
  const pushText = (raw: string) => {
    raw.split("\n").forEach((line, i) => {
      if (i > 0) nodes.push({ type: "hardBreak" })
      if (line) nodes.push({ type: "text", text: line })
    })
  }

  // Recursa dentro del mark: `**$\pm$**` (lo que copia Gemini/ChatGPT) debe dar Ecuación, no
  // texto bold literal. Solo los text nodes llevan el mark; la Ecuación queda sin él.
  const pushMarked = (inner: string, marks: string[]) => {
    for (const n of parseInline(inner))
      nodes.push(
        n.type === "text"
          ? { ...n, marks: [...(n.marks ?? []), ...marks.map((type) => ({ type }))] }
          : n,
      )
  }

  let last = 0
  for (const m of text.matchAll(INLINE_RE)) {
    pushText(text.slice(last, m.index))
    if (m[1] !== undefined) nodes.push({ type: "text", text: m[1], marks: [{ type: "code" }] })
    else if (m[2] !== undefined) pushMarked(m[2], ["bold", "italic"])
    else if (m[3] !== undefined || m[4] !== undefined) pushMarked((m[3] ?? m[4])!, ["bold"])
    else if (m[5] !== undefined) pushMarked(m[5], ["strike"])
    else if (m[6] !== undefined || m[7] !== undefined) pushMarked((m[6] ?? m[7])!, ["italic"])
    else if (m[8] !== undefined) nodes.push({ type: NODE.inlineMath, attrs: { latex: m[8] } })
    last = m.index + m[0].length
  }
  pushText(text.slice(last))
  return nodes
}

const FENCE_RE = /^```(.*)$/
const HEADING_RE = /^(#{1,6})\s+(.*)$/
const HR_RE = /^(-{3,}|\*{3,}|_{3,})\s*$/
const QUOTE_RE = /^>\s?/
// Tipos de Callout: única lista (nodo, slash, export y parse salen de acá). En este módulo y no en
// callout.tsx para no arrastrar React/tiptap a los consumidores del markdown.
export const CALLOUT_KINDS = ["note", "warning", "tip"] as const
export type CalloutKind = (typeof CALLOUT_KINDS)[number]
// Texto tras el marcador (Obsidian, IA) = primera línea del cuerpo; GFM lo deja solo.
const CALLOUT_RE = new RegExp(`^\\[!(${CALLOUT_KINDS.join("|")})\\][ \\t]*(.*)$`, "i")
// Imagen en su propia línea: `![alt](src "w=320")`. El título `w=` es opcional.
// Solo http(s), data:image y relativas: el markdown puede venir del modelo/pegado (sin `javascript:`).
const SAFE_SRC_RE = /^(?:https?:|data:image\/|[^:]*$)/i
const IMAGE_RE = /^!\[([^\]]*)\]\((\S+?)(?: "w=(\d+)")?\)\s*$/
const BULLET_RE = /^[-*]\s+/
// To-do: lo que emite block() para taskItem (`- [ ] `/`- [x] `); va antes que BULLET_RE.
const TASK_RE = /^[-*]\s+\[[ xX]\]\s+/
const ORDERED_RE = /^\d+\.\s+/
// Ecuación bloque: abre una línea que empieza con `$$`; cierra la primera línea (la misma u otra)
// que termina en `$$` — LaTeX multilínea del export, o `$$`/`$$` en líneas propias como pega
// ChatGPT. `$` adentro vale (`\text{$x$}`). Sin cierre queda texto.
const BLOCK_MATH_OPEN_RE = /^\$\$/
const BLOCK_MATH_CLOSE_RE = /\$\$\s*$/
const SPECIAL_LINE_RE = new RegExp(
  [FENCE_RE, HEADING_RE, HR_RE, QUOTE_RE, BULLET_RE, ORDERED_RE, BLOCK_MATH_OPEN_RE, IMAGE_RE]
    .map((r) => r.source)
    .join("|"),
)

// Tabla GFM: fila de celdas con `|` seguida de una fila separadora (solo `-`, `:` y pipes).
const DELIM_RE = /^[\s:|-]+$/

function isDelimiter(line: string): boolean {
  return line.includes("-") && DELIM_RE.test(line)
}

// Parte una fila en celdas: respeta pipes escapados (`\|`) y trims los bordes.
function splitRow(line: string): string[] {
  let s = line.trim()
  if (s.startsWith("|")) s = s.slice(1)
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1)
  return s.split(/(?<!\\)\|/).map((c) => c.trim().replaceAll("\\|", "|"))
}

// Pad/trunca una fila al ancho de la tabla — la misma regla en parse y serialize (round-trip).
function padRow(cells: string[], cols: number): string[] {
  return Array.from({ length: cols }, (_, i) => cells[i] ?? "")
}

function tableRow(cells: string[], cols: number, header: boolean): Node {
  return {
    type: "tableRow",
    content: padRow(cells, cols).map((text) => ({
      type: header ? "tableHeader" : "tableCell",
      content: [{ type: "paragraph", content: parseInline(text) }],
    })),
  }
}

function parseTable(lines: string[], i: number): [Node, number] {
  const cols = splitRow(lines[i + 1]).length // el separador define el ancho
  const rows: Node[] = [tableRow(splitRow(lines[i]), cols, true)]
  i += 2 // header + separador
  // Como GFM: la tabla termina ante una línea en blanco o el arranque de otro bloque (heading,
  // lista, quote, fence...) aunque traiga un pipe.
  while (i < lines.length && lines[i].includes("|") && !SPECIAL_LINE_RE.test(lines[i]))
    rows.push(tableRow(splitRow(lines[i++]), cols, false))
  return [{ type: "table", content: rows }, i]
}

function listItems(lines: string[], start: number, itemRe: RegExp): [Node[], number] {
  const items: Node[] = []
  let i = start
  while (i < lines.length && itemRe.test(lines[i])) {
    const head = lines[i]
    const content = [{ type: "paragraph", content: parseInline(lines[i].replace(itemRe, "")) }]
    i++
    // Líneas de continuación indentadas (paste de ChatGPT/Claude: `1. ítem` + `   más texto`)
    // y los blanks intermedios entran al MISMO listItem — cortar acá partía la lista en un
    // <ol> por ítem y todos volvían a numerar desde 1.
    while (i < lines.length) {
      if (lines[i].trim() === "") {
        // Blank dentro de la lista: sólo se traga si sigue otra línea del mismo bloque
        // (ítem o continuación indentada). Si viene texto de otro nivel, corta la lista.
        const next = lines[i + 1]
        if (next === undefined || !(itemRe.test(next) || /^	| {2,}/.test(next))) break
        i++
        continue
      }
      if (itemRe.test(lines[i])) break
      if (!/^(	| {2,})/.test(lines[i])) break
      content.push({
        type: "paragraph",
        content: parseInline(lines[i].replace(/^(	| {2,})/, "")),
      })
      i++
    }
    items.push(
      itemRe === TASK_RE
        ? { type: "taskItem", attrs: { checked: /\[[xX]\]/.test(head) }, content }
        : { type: "listItem", content },
    )
  }
  return [items, i]
}

// Parsea líneas de Markdown a bloques Tiptap. Contraparte de blocks()/block() arriba.
function parseBlocks(text: string): Node[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n")
  const result: Node[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    if (line.trim() === "") {
      i++
      continue
    }

    const fence = line.match(FENCE_RE)
    if (fence) {
      const codeLines: string[] = []
      i++
      while (i < lines.length && !FENCE_RE.test(lines[i])) codeLines.push(lines[i++])
      i++ // cierra ```
      result.push({
        type: "codeBlock",
        attrs: fence[1].trim() ? { language: fence[1].trim() } : {},
        content: codeLines.length ? [{ type: "text", text: codeLines.join("\n") }] : [],
      })
      continue
    }

    const heading = line.match(HEADING_RE)
    if (heading) {
      result.push({
        type: "heading",
        attrs: { level: heading[1].length },
        content: parseInline(heading[2]),
      })
      i++
      continue
    }

    if (BLOCK_MATH_OPEN_RE.test(line)) {
      // La línea que abre también puede cerrar (`$$x$$`), pero no con su propio `$$` de apertura.
      let end = i
      while (
        end < lines.length &&
        !BLOCK_MATH_CLOSE_RE.test(end === i ? line.slice(2) : lines[end])
      )
        end++
      if (end < lines.length) {
        const latex = lines
          .slice(i, end + 1)
          .join("\n")
          .trim()
          .slice(2, -2)
          .trim()
        result.push({ type: NODE.blockMath, attrs: { latex } })
        i = end + 1
        continue
      }
    }

    const image = line.match(IMAGE_RE)
    if (image && SAFE_SRC_RE.test(image[2])) {
      const [, alt, src, width] = image
      result.push({
        type: "image",
        attrs: { src, ...(alt && { alt }), ...(width && { width: Number(width) }) },
      })
      i++
      continue
    }

    if (HR_RE.test(line.trim())) {
      result.push({ type: "horizontalRule" })
      i++
      continue
    }

    if (QUOTE_RE.test(line)) {
      const quoteLines: string[] = []
      while (i < lines.length && QUOTE_RE.test(lines[i]))
        quoteLines.push(lines[i++].replace(QUOTE_RE, ""))
      const [, kind, rest] = quoteLines[0].match(CALLOUT_RE) ?? []
      const body = rest ? [rest, ...quoteLines.slice(1)] : quoteLines.slice(1)
      const callout = kind ? parseBlocks(body.join("\n")) : []
      result.push(
        kind
          ? {
              type: NODE.callout,
              attrs: { kind: kind.toLowerCase() },
              // `> [!NOTE]` solo: block+ exige un hijo, nodeFromJSON no valida.
              content: callout.length ? callout : [{ type: "paragraph" }],
            }
          : { type: "blockquote", content: parseBlocks(quoteLines.join("\n")) },
      )
      continue
    }

    if (TASK_RE.test(line)) {
      const [items, next] = listItems(lines, i, TASK_RE)
      result.push({ type: "taskList", content: items })
      i = next
      continue
    }

    if (BULLET_RE.test(line)) {
      const [items, next] = listItems(lines, i, BULLET_RE)
      result.push({ type: "bulletList", content: items })
      i = next
      continue
    }

    if (ORDERED_RE.test(line)) {
      const [items, next] = listItems(lines, i, ORDERED_RE)
      result.push({ type: "orderedList", content: items })
      i = next
      continue
    }

    // Tabla GFM: header con pipes + fila separadora con LA MISMA cantidad de celdas (sin el match
    // de ancho, "Resumen | notas" seguido de un --- de HR se comería el texto como tabla).
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      isDelimiter(lines[i + 1]) &&
      splitRow(lines[i]).length === splitRow(lines[i + 1]).length
    ) {
      const [table, next] = parseTable(lines, i)
      result.push(table)
      i = next
      continue
    }

    // La primera línea entra siempre: un `$$` sin cierre es especial pero cae acá como texto.
    const paraLines: string[] = [lines[i++]]
    while (i < lines.length && lines[i].trim() !== "" && !SPECIAL_LINE_RE.test(lines[i])) {
      paraLines.push(lines[i++])
    }
    result.push({ type: "paragraph", content: parseInline(paraLines.join("\n")) })
  }

  return result
}

export function markdownToDoc(text: string): TiptapDoc {
  return { type: "doc", content: parseBlocks(text) }
}

// Attrs que el editor rellena solo: perderlos no cambia nada visible.
const DEFAULT_ATTRS: Record<string, unknown> = { colspan: 1, rowspan: 1, start: 1, alt: "" }

// Forma comparable de un nodo, sin lo que da igual perder.
function canon(n: Node): unknown {
  const attrs = Object.entries(n.attrs ?? {})
    // height de imagen es sólo caché para CLS: se re-mide en onLoad.
    .filter(
      ([k, v]) => v != null && DEFAULT_ATTRS[k] !== v && !(n.type === "image" && k === "height"),
    )
    .toSorted(([a], [b]) => a.localeCompare(b))
  const marks = keptMarks(n)
    .map((m) => m.type)
    .toSorted()
  // Sin la URL linkeada, sus vecinos tienen las mismas marks y el parser los devuelve en un solo texto.
  const children: Node[] = []
  for (const c of n.content ?? []) {
    // ponytail: las líneas en blanco (párrafos vacíos) no cuentan como pérdida.
    if (c.type === "paragraph" && !c.content?.length) continue
    const prev = children.at(-1)
    if (prev?.type === "text" && c.type === "text" && markKey(prev) === markKey(c))
      children[children.length - 1] = { ...prev, text: `${prev.text}${c.text}` }
    else children.push({ ...c, marks: c.marks && keptMarks(c) })
  }
  return [n.type, n.text, attrs, marks, children.map(canon)]
}

// Una URL linkeada a sí misma la vuelve a pintar PlainUrlLinks.
const keptMarks = (n: Node) =>
  (n.marks ?? []).filter((m) => !(m.type === "link" && m.attrs?.href === n.text))

const markKey = (n: Node) =>
  keptMarks(n)
    .map((m) => m.type)
    .toSorted()
    .join()

// ¿Se pierde algo si el cuerpo sale a Markdown y vuelve? Comparar el round-trip, y no una lista de
// nodos prohibidos, cubre también lo que el editor sume mañana.
export function markdownLoses(doc: TiptapDoc): boolean {
  const back = markdownToDoc(docToMarkdown(doc))
  return JSON.stringify(canon(doc as Node)) !== JSON.stringify(canon(back as Node))
}

// Descarga cliente-side pura (notes/03). Sin pantalla ni tabla nueva.
export function downloadMarkdown(title: string, doc: TiptapDoc) {
  const name = (title.trim() || "nota").replace(/[^\w-]+/g, "-")
  const blob = new Blob([docToMarkdown(doc)], { type: "text/markdown" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `${name}.md`
  a.click()
  URL.revokeObjectURL(url)
}
