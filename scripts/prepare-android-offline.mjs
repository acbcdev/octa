import { access, mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

export const DEFAULT_CAPACITOR_SERVER_URL = "https://octa.acbc.dev/"
const URL_PLACEHOLDER = "__CAPACITOR_SERVER_URL__"

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const DEFAULT_TEMPLATE_PATH = path.join(REPO_ROOT, "public", "offline.html")
const DEFAULT_OUT_DIR = path.join(REPO_ROOT, "dist")

const FALLBACK_INDEX_HTML = `<!doctype html>
<html lang="es">
  <head><meta charset="utf-8"><title>Octa</title></head>
  <body><p>Abrí Octa con conexión a internet.</p></body>
</html>
`

function resolveServerUrl(serverUrl) {
  const raw = (serverUrl ?? process.env.CAPACITOR_SERVER_URL ?? "").trim()
  if (!raw) return DEFAULT_CAPACITOR_SERVER_URL
  const parsed = new URL(raw)
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported CAPACITOR_SERVER_URL protocol: ${parsed.protocol}`)
  }
  return parsed.href
}

export async function prepareAndroidOffline({
  templatePath = DEFAULT_TEMPLATE_PATH,
  outDir = DEFAULT_OUT_DIR,
  serverUrl,
} = {}) {
  const url = resolveServerUrl(serverUrl)
  const template = await readFile(templatePath, "utf8")
  const quotedPlaceholder = `"${URL_PLACEHOLDER}"`
  if (!template.includes(quotedPlaceholder)) {
    throw new Error(`Offline template is missing ${quotedPlaceholder} placeholder`)
  }

  const escapedUrlLiteral = JSON.stringify(url).replaceAll("<", "\\u003c")
  const html = template.replaceAll(quotedPlaceholder, escapedUrlLiteral)
  await mkdir(outDir, { recursive: true })

  const offlinePath = path.join(outDir, "offline.html")
  await writeFile(offlinePath, html, "utf8")

  const indexPath = path.join(outDir, "index.html")
  try {
    await access(indexPath)
  } catch {
    await writeFile(indexPath, FALLBACK_INDEX_HTML, "utf8")
  }

  return { url, offlinePath, indexPath, html }
}

const isDirectRun =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  await prepareAndroidOffline()
}
