import { useCallback } from "react"
import { useLocalStorage, type Codec } from "@/core/hooks/use-stored"

// Cómo se ve el sidebar y qué muestra. Preferencia de UI pura, por dispositivo (como el tema y los
// pins). Abierto/colapsado no vive acá: es de `useSidebarCollapsed`.
// Un módulo nuevo suma su id a SIDEBAR_ITEMS: a quien ya personalizó le aparece visible y al final.
export const SIDEBAR_ITEMS = ["new", "search", "chat", "investments", "expenses"] as const
export const SIDEBAR_GROUPS = ["pinned", "active", "recent", "chats"] as const
export type SidebarItemId = (typeof SIDEBAR_ITEMS)[number]
export type SidebarGroupId = (typeof SIDEBAR_GROUPS)[number]

export type Entry<Id extends string = string> = { id: Id; visible: boolean }

// El primero de cada lista es el default.
const OPTIONS = {
  style: ["sidebar", "floating", "inset"],
  width: ["normal", "narrow", "wide"],
  rows: ["normal", "compact", "roomy"],
  closed: ["hidden", "icons"],
} as const
type Options = { [K in keyof typeof OPTIONS]: (typeof OPTIONS)[K][number] }

export type SidebarPrefs = Options & {
  items: Entry<SidebarItemId>[]
  groups: Entry<SidebarGroupId>[]
}

const WIDTH: Record<Options["width"], string> = {
  narrow: "12rem",
  normal: "clamp(13.5rem, 18vw, 260px)",
  wide: "clamp(17rem, 24vw, 20rem)",
}
const ROW: Record<Options["rows"], string> = { compact: "1.75rem", normal: "2rem", roomy: "2.5rem" }

export const sidebarVars = ({ width, rows }: SidebarPrefs) => ({
  "--sidebar-width": WIDTH[width],
  "--sidebar-width-icon": "3rem",
  "--sidebar-row": ROW[rows],
})

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {}

// Lo guardado en su orden (sin ids repetidos ni que ya no existan) y después lo que no estaba.
function arrange<Id extends string>(ids: readonly Id[], saved: unknown): Entry<Id>[] {
  const entries = new Map<Id, Entry<Id>>()
  for (const raw of Array.isArray(saved) ? saved : []) {
    const { id, visible } = record(raw)
    const known = ids.find((x) => x === id)
    if (known && !entries.has(known)) entries.set(known, { id: known, visible: visible !== false })
  }
  for (const id of ids) if (!entries.has(id)) entries.set(id, { id, visible: true })
  return [...entries.values()]
}

const pick = <T>(values: readonly [T, ...T[]], saved: unknown): T =>
  values.find((v) => v === saved) ?? values[0]

function parsePrefs(raw: string | null): SidebarPrefs {
  let saved: Record<string, unknown> = {}
  try {
    saved = record(JSON.parse(raw ?? "{}"))
  } catch {
    // JSON roto: defaults.
  }
  return {
    style: pick(OPTIONS.style, saved.style),
    width: pick(OPTIONS.width, saved.width),
    rows: pick(OPTIONS.rows, saved.rows),
    closed: pick(OPTIONS.closed, saved.closed),
    items: arrange(SIDEBAR_ITEMS, saved.items),
    groups: arrange(SIDEBAR_GROUPS, saved.groups),
  }
}

const codec: Codec<SidebarPrefs> = { parse: parsePrefs, serialize: (v) => JSON.stringify(v) }

export function useSidebarPrefs() {
  const [prefs, setPrefs] = useLocalStorage("octa:sidebar", codec)
  const patch = useCallback(
    (next: Partial<SidebarPrefs>) => setPrefs((prev) => ({ ...prev, ...next })),
    [setPrefs],
  )
  return [prefs, patch] as const
}
