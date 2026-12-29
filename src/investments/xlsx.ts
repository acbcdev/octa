// Lee una hoja de un .xlsx con lo que trae el navegador: es un zip con XML adentro.
// El archivo viene de afuera: cualquier cosa rara tira un error y no se lee a medias.

// Un export de años pesa unos cientos de KB. El tope frena un archivo chico que se infla en memoria.
const MAX_BYTES = 20_000_000

// Una fila: letra de columna → texto de la celda. Los números y las fechas llegan como texto.
export type SheetRow = Map<string, string>

export async function sheetNames(file: Blob): Promise<string[]> {
  const part = await open(file)
  return all(await part("xl/workbook.xml"), "sheet").map((s) => s.getAttribute("name")!)
}

// null = el libro no tiene esa hoja.
export async function readSheet(file: Blob, sheet: string): Promise<SheetRow[] | null> {
  const part = await open(file)

  const workbook = await part("xl/workbook.xml")
  const entry = all(workbook, "sheet").find((s) => s.getAttribute("name") === sheet)
  if (!entry) return null
  const rels = all(await part("xl/_rels/workbook.xml.rels"), "Relationship")
  const target = rels
    .find((r) => r.getAttribute("Id") === entry.getAttribute("r:id"))!
    .getAttribute("Target")!
  const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`

  // Excel guarda los textos aparte y la celda sólo trae su posición.
  const strings = part.has("xl/sharedStrings.xml")
    ? all(await part("xl/sharedStrings.xml"), "si").map(textOf)
    : []

  return all(await part(path), "row").map((row) => {
    const cells: SheetRow = new Map()
    for (const c of all(row, "c")) {
      const column = c.getAttribute("r")!.replace(/\d+$/, "")
      const value = all(c, "v")[0]?.textContent
      const type = c.getAttribute("t")
      const text = type === "s" ? strings[Number(value)] : type === "inlineStr" ? textOf(c) : value
      if (text) cells.set(column, text)
    }
    return cells
  })
}

async function open(file: Blob) {
  if (file.size > MAX_BYTES) throw new Error("archivo demasiado grande")
  return unzip(await file.arrayBuffer())
}

const all = (node: Document | Element, tag: string) => [...node.getElementsByTagNameNS("*", tag)]
// Un texto con formato viene partido en varios <t>.
const textOf = (node: Element) =>
  all(node, "t")
    .map((t) => t.textContent)
    .join("")

// El directorio del zip está al final. Los tamaños del encabezado de cada archivo pueden venir en
// cero; los del directorio, no.
function unzip(buffer: ArrayBuffer) {
  const view = new DataView(buffer)
  let end = buffer.byteLength - 22
  while (view.getUint32(end, true) !== 0x06054b50) end--
  const entries = new Map<string, { method: number; size: number; offset: number }>()
  let at = view.getUint32(end + 16, true)
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const nameLength = view.getUint16(at + 28, true)
    entries.set(new TextDecoder().decode(new Uint8Array(buffer, at + 46, nameLength)), {
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      offset: view.getUint32(at + 42, true),
    })
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }

  const part = async (path: string): Promise<Document> => {
    const { method, size, offset } = entries.get(path)!
    const start =
      offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true)
    const data = new Response(new Uint8Array(buffer, start, size)).body!
    // 0 = guardado sin comprimir, 8 = deflate; con otro, el XML no parsea.
    const bytes = method === 8 ? data.pipeThrough(new DecompressionStream("deflate-raw")) : data
    return parse(await decode(bytes))
  }
  return Object.assign(part, { has: (path: string) => entries.has(path) })
}

async function decode(bytes: ReadableStream<Uint8Array<ArrayBuffer>>): Promise<string> {
  const decoder = new TextDecoder()
  const reader = bytes.getReader()
  let text = ""
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    total += value.byteLength
    if (total > MAX_BYTES) {
      await reader.cancel()
      throw new Error("archivo demasiado grande")
    }
    text += decoder.decode(value, { stream: true })
  }
}

function parse(xml: string): Document {
  // OOXML prohíbe el DTD; con él, unas pocas entidades se expanden hasta llenar la memoria.
  if (xml.includes("<!DOCTYPE")) throw new Error("XML con DTD")
  const doc = new DOMParser().parseFromString(xml, "application/xml")
  if (doc.getElementsByTagName("parsererror").length > 0) throw new Error("XML inválido")
  return doc
}
