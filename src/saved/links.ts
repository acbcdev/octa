import type { SavedItem } from "@/core/types/database"

const URL_RE = /https?:\/\/[^\s<>"]+/g
// Con más texto que esto al lado del link la tarjeta lo cortaría: se abre entero en octa.
const MAX_LABEL = 120

export type TextPart = { text: string; href?: string }

// Parte el texto en tramos, con los links aparte. El signo que cierra la frase no es del link.
export function textParts(text: string): TextPart[] {
  const parts: TextPart[] = []
  let from = 0
  for (const { 0: raw, index } of text.matchAll(URL_RE)) {
    const href = trimEnd(raw)
    if (!URL.canParse(href)) continue
    if (index > from) parts.push({ text: text.slice(from, index) })
    parts.push({ text: href, href })
    from = index + href.length
  }
  if (from < text.length) parts.push({ text: text.slice(from) })
  return parts
}

// Un ")" es del link sólo si también se abrió adentro, como en los de Wikipedia.
function trimEnd(raw: string): string {
  const href = raw.replace(/[.,;:!?'"]+$/, "")
  const extra = href.endsWith(")") && href.split(")").length > href.split("(").length
  return extra ? trimEnd(href.slice(0, -1)) : href
}

export type SavedLink = { href: string; host: string; label: string }

// El link al que lleva un Guardado, o null si es una imagen o un texto: esos se abren en octa.
export function savedLink(item: Pick<SavedItem, "text" | "image">): SavedLink | null {
  if (item.image) return null
  const parts = textParts(item.text)
  const links = parts.filter((p) => p.href)
  if (links.length !== 1) return null
  const label = parts
    .filter((p) => !p.href)
    .map((p) => p.text)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
  if (label.length > MAX_LABEL) return null
  const url = new URL(links[0].href!)
  return {
    href: url.href,
    host: url.hostname.replace(/^www\./, ""),
    label: label || readablePath(url),
  }
}

// Sin texto propio, lo más legible del link es su ruta. La portada de un sitio no tiene.
function readablePath(url: URL) {
  const path = (url.pathname + url.search).replace(/^\/|\/$/g, "")
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

// Cómo nombrarlo en un botón o una confirmación.
export function savedName(item: Pick<SavedItem, "text" | "image">) {
  const link = savedLink(item)
  const name = link ? link.label || link.host : item.text.trim().split("\n")[0]
  if (!name) return "Imagen"
  return name.length > 60 ? `${name.slice(0, 60).trimEnd()}…` : name
}
