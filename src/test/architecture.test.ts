/// <reference types="node" />
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { describe, it, expect } from "vitest"

// Fitness functions de arquitectura del repo. Reglas que antes vivían solo en prosa (ADRs y
// AGENTS.md) ahora rompen el build si alguien cruza la frontera.

const SRC = join(__dirname, "..")

// Unicos lugares autorizados a tocar el cliente crudo de Supabase.
const CLIENT_OWNER = "core/store/supabase-store.ts" // unico que llama getSupabase()
const CLIENT_FACTORY = "core/lib/supabase.ts" // unico que llama createClient()

const NON_AUTH_DOMAIN_IMPORT =
  /from\s+["']@\/(notebooks|notes|habits|saved|flashcards|due|goals|expenses|review|settings|agent|landing)\//
const DOMAIN_OR_SHELL_IMPORT =
  /from\s+["']@\/(notebooks|notes|habits|saved|flashcards|due|goals|expenses|review|settings|auth|agent|shell|landing)\//
const STATIC_VALUE_IMPORT =
  /^\s*import\s+(?:["']([^"']+)["']|(?!type\b)(?:\*\s+as\s+\w+|\{[^}]*\}|\w+(?:\s*,\s*(?:\{[^}]*\}|\*\s+as\s+\w+))?)\s+from\s+["']([^"']+)["'])/gm
const SHELL_IMPORT = /from\s+["']@\/shell\//
const PURE_CORE_PREFIXES = [
  "core/components/",
  "core/ui/",
  "core/hooks/",
  "core/lib/",
  "core/store/",
  "core/types/",
]
const CAPACITOR_OWNERS = ["core/native/", "habits/native-timer-effects.ts"]

function tsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = join(dir, e.name)
    if (e.isDirectory()) return tsFiles(full)
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [full] : []
  })
}

const sourceFiles = tsFiles(SRC).map((f) => ({
  rel: f.slice(SRC.length + 1),
  text: readFileSync(f, "utf8"),
}))

describe("ADR 0011 — la DB solo se toca por el seam Store", () => {
  it("solo supabase-store.ts llama getSupabase() (el cliente)", () => {
    const offenders = sourceFiles
      .filter((f) => f.rel !== CLIENT_OWNER)
      // borra la linea de la DEFINICION antes de buscar llamadas, si no el propio
      // factory (`export function getSupabase()`) se auto-flaggea.
      .filter((f) => /getSupabase\s*\(/.test(f.text.replace(/.*function getSupabase.*/g, "")))
      .map((f) => f.rel)
    expect(offenders, `cruzan el seam hacia el cliente crudo:\n${offenders.join("\n")}`).toEqual([])
  })

  it("solo core/lib/supabase.ts llama createClient()", () => {
    const offenders = sourceFiles
      .filter((f) => f.rel !== CLIENT_FACTORY && /createClient\s*[(<]/.test(f.text))
      .map((f) => f.rel)
    expect(offenders, `crean un cliente fuera del factory:\n${offenders.join("\n")}`).toEqual([])
  })
})

describe("ADR 0027 — núcleo del Agente aislado", () => {
  it("el núcleo del Agente (core/agent) no importa módulos de dominio ni shell", () => {
    const offenders = sourceFiles
      .filter((f) => f.rel.startsWith("core/agent/") && DOMAIN_OR_SHELL_IMPORT.test(f.text))
      .map((f) => f.rel)
    expect(offenders, `el núcleo conoce dominio o shell:\n${offenders.join("\n")}`).toEqual([])
  })

  it("el núcleo del Agente (core/agent) no importa íconos ni componentes UI", () => {
    const UI = /from\s+["'](lucide-react|@\/core\/(ui|components)\/)/
    const offenders = sourceFiles
      .filter((f) => f.rel.startsWith("core/agent/") && UI.test(f.text))
      .map((f) => f.rel)
    expect(offenders, `el núcleo importa UI o íconos:\n${offenders.join("\n")}`).toEqual([])
  })
})

describe("Fronteras de capas (core, shell y auth)", () => {
  it("ningún módulo en core/ importa desde shell/", () => {
    const offenders = sourceFiles
      .filter((f) => f.rel.startsWith("core/") && SHELL_IMPORT.test(f.text))
      .map((f) => f.rel)
    expect(offenders, `core/ depende del shell:\n${offenders.join("\n")}`).toEqual([])
  })

  it("la capa pura de core/ no importa módulos de dominio ni shell", () => {
    const offenders = sourceFiles
      .filter(
        (f) =>
          PURE_CORE_PREFIXES.some((prefix) => f.rel.startsWith(prefix)) &&
          DOMAIN_OR_SHELL_IMPORT.test(f.text),
      )
      .map((f) => f.rel)
    expect(offenders, `core puro importa dominio o shell:\n${offenders.join("\n")}`).toEqual([])
  })

  it("auth/ no importa módulos de dominio", () => {
    const offenders = sourceFiles
      .filter((f) => f.rel.startsWith("auth/") && NON_AUTH_DOMAIN_IMPORT.test(f.text))
      .map((f) => f.rel)
    expect(offenders, `auth/ depende de dominio:\n${offenders.join("\n")}`).toEqual([])
  })
})

describe("ADR 0029 — aislamiento nativo (Capacitor)", () => {
  it("ningún archivo importa @capacitor/* de forma estática (protege el bundle web)", () => {
    const offenders = sourceFiles
      .filter((f) =>
        [...f.text.matchAll(STATIC_VALUE_IMPORT)].some((m) =>
          (m[1] ?? m[2]).startsWith("@capacitor/"),
        ),
      )
      .map((f) => f.rel)
    expect(offenders, `import estático de Capacitor en:\n${offenders.join("\n")}`).toEqual([])
  })

  it("solo core/native/ y habits/native-timer-effects.ts importan @capacitor/*", () => {
    const ANY_CAP_IMPORT = /(?:from\s+|import\s*\(\s*)["']@capacitor\//
    const offenders = sourceFiles
      .filter(
        (f) =>
          !CAPACITOR_OWNERS.some((owner) =>
            owner.endsWith("/") ? f.rel.startsWith(owner) : f.rel === owner,
          ) && ANY_CAP_IMPORT.test(f.text),
      )
      .map((f) => f.rel)
    expect(
      offenders,
      `import de Capacitor fuera de adapters nativos:\n${offenders.join("\n")}`,
    ).toEqual([])
  })
})
