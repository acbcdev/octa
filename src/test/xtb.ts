import { crc32, deflateRawSync } from "node:zlib"

// Un export de XTB con la forma del real y datos inventados: las hojas, los metadatos, el encabezado
// en la fila 5 y la fila Total (.scratch/inversiones/issues/09-importar-export-xtb.md).

type Cell = string | number | null
type CashRow = {
  type: string
  ticker?: string
  name?: string
  category?: string
  // UTC.
  time: string
  amount: number
  comment?: string
}

const HEADER = [
  "Type",
  "Instrument",
  "Ticker",
  "Category",
  "Time",
  "Amount",
  "ID",
  "Comment",
  "Product",
  "Position ID",
]

// Fecha serial de Excel: días desde 1899-12-30.
const serial = (utc: string) => (Date.parse(utc) - Date.UTC(1899, 11, 30)) / 86_400_000

export function xtbExport(
  rows: CashRow[],
  { inline = false, currency = "USD" as string | null } = {},
): File {
  const total = rows.reduce((sum, r) => sum + r.amount, 0)
  return workbook(
    {
      "Closed Positions": [["Instrument", "Ticker"]],
      "Cash Operations": [
        ["Account", "00000000"],
        ["Name", "Fulano"],
        ["Date from", "2025-01-01"],
        ["Date to", "2025-12-31"],
        HEADER,
        ...rows.map((r, i): Cell[] => [
          r.type,
          r.name ?? null,
          r.ticker ?? null,
          r.category ?? (r.ticker ? "STOCK" : null),
          serial(r.time),
          r.amount,
          1000 + i,
          r.comment ?? null,
          "My Trades",
          r.ticker ? 2000 + i : null,
        ]),
        ["Total", null, null, null, null, total],
      ],
      // `currency: null` = sin el bloque de resumen.
      "Open Positions": [
        ["Account", "00000000"],
        ...(currency
          ? [
              ["Product", "Metric", "Amount", "Currency"],
              ["My Trades", "Open position value", 150, currency],
              ["My Trades", "Profit/loss", 12.5, currency],
            ]
          : []),
        ["Instrument", "Ticker", "Type", "Category"],
        ["Abecé", "ABC.US", "BUY", "ETF"],
      ],
    },
    inline,
  )
}

const xml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;")

// Excel guarda los textos aparte (sharedStrings); otros programas, dentro de la celda.
export function workbook(sheets: Record<string, Cell[][]>, inline = false): File {
  const strings: string[] = []
  const cell = (value: Cell, ref: string) => {
    if (value === null) return ""
    if (typeof value === "number") return `<c r="${ref}"><v>${value}</v></c>`
    if (inline) return `<c r="${ref}" t="inlineStr"><is><t>${xml(value)}</t></is></c>`
    return `<c r="${ref}" t="s"><v>${strings.push(value) - 1}</v></c>`
  }
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
  const names = Object.keys(sheets)
  const parts: Record<string, string> = {
    "xl/workbook.xml": `<workbook xmlns="${main}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names
      .map((name, i) => `<sheet name="${xml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names
      .map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join("")}</Relationships>`,
  }
  names.forEach((name, i) => {
    const body = sheets[name].map(
      (row, y) =>
        `<row r="${y + 1}">${row.map((v, x) => cell(v, `${String.fromCharCode(65 + x)}${y + 1}`)).join("")}</row>`,
    )
    parts[`xl/worksheets/sheet${i + 1}.xml`] =
      `<worksheet xmlns="${main}"><sheetData>${body.join("")}</sheetData></worksheet>`
  })
  if (!inline)
    parts["xl/sharedStrings.xml"] =
      `<sst xmlns="${main}">${strings.map((s) => `<si><t>${xml(s)}</t></si>`).join("")}</sst>`
  return new File([zip(parts)], "export.xlsx")
}

export function zip(parts: Record<string, string>): Uint8Array<ArrayBuffer> {
  const files: Buffer[] = []
  const directory: Buffer[] = []
  let offset = 0
  for (const [path, text] of Object.entries(parts)) {
    const name = Buffer.from(path)
    const raw = Buffer.from(text)
    const data = deflateRawSync(raw)
    // Los campos que comparten los dos encabezados: versión, flags, método, fecha, CRC, tamaños.
    const common = Buffer.alloc(26)
    common.writeUInt16LE(20, 0)
    common.writeUInt16LE(8, 4)
    common.writeUInt32LE(crc32(raw), 10)
    common.writeUInt32LE(data.length, 14)
    common.writeUInt32LE(raw.length, 18)
    common.writeUInt16LE(name.length, 22)
    const local = Buffer.concat([Buffer.from("PK\x03\x04"), common, name, data])
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE(offset, 10)
    directory.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00"), common, tail, name]))
    files.push(local)
    offset += local.length
  }
  const central = Buffer.concat(directory)
  const end = Buffer.alloc(18)
  end.writeUInt16LE(files.length, 4)
  end.writeUInt16LE(files.length, 6)
  end.writeUInt32LE(central.length, 8)
  end.writeUInt32LE(offset, 12)
  return new Uint8Array(Buffer.concat([...files, central, Buffer.from("PK\x05\x06"), end]))
}
