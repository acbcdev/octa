import type { ContextRef } from "@/core/agent/attachments"
import type { Snapshot } from "@/core/store/types"

// Orden del picker de contexto (`+` y `@` del composer): sale de lo que el usuario tiene abierto.
// Puro: Snapshot → lista. `useOpenContext` (agent-panel) ya resuelve ese contexto para el sidebar,
// el dialog de Repaso y /chat, así que acá no hay lógica por superficie.
export type PickKind = ContextRef["kind"]
type Group = "aqui" | "reciente" | "hoy" | "otros"
export type Open = { kind: "nota" | "notebook"; id: string } | null

export type RankedItem = {
  kind: PickKind
  id: string // "*" con kind "habito" = todos los hábitos
  label: string
  hint: string
  icon: string | null
  score: number
}

export const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

// 3 = prefijo, 2 = inicio de palabra, 1 = contiene, -1 = no matchea, 0 = sin query.
function match(label: string, q: string) {
  if (!q) return 0
  const l = norm(label)
  if (l.startsWith(q)) return 3
  if (l.split(/\s+/).some((w) => w.startsWith(q))) return 2
  return l.includes(q) ? 1 : -1
}

const H = 3_600_000
export function ago(iso: string, now: number) {
  const h = Math.max(0, (now - Date.parse(iso)) / H)
  if (h < 1) return "ahora"
  if (h < 24) return `hace ${Math.floor(h)} h`
  return `hace ${Math.floor(h / 24)} d`
}

// El grupo manda (aquí > reciente > hoy > otros); dentro del grupo, `sub` (0..99).
const BASE: Record<Group, number> = { aqui: 400, reciente: 300, hoy: 200, otros: 100 }
const RECENT_H = 24 * 7
const fresh = (iso: string, now: number) =>
  Math.round(99 * Math.exp(-(now - Date.parse(iso)) / H / 72))

// Con query manda la calidad del match; el contexto solo desempata. NO excluye lo abierto ni lo ya
// adjunto (eso lo filtra quien llama: depende del chip).
export function rankContext(
  snap: Pick<Snapshot, "notebooks" | "notes" | "habits">,
  open: Open,
  query = "",
  kind?: PickKind,
  now = Date.now(),
  today = new Date(now).getDay(),
): RankedItem[] {
  const q = norm(query)
  const notes = snap.notes.filter((n) => n.kind === "note")
  const touched = (n: { updated_at?: string; created_at: string }) => n.updated_at ?? n.created_at
  const openNote = open?.kind === "nota" ? notes.find((n) => n.id === open.id) : undefined
  const nbId = open?.kind === "notebook" ? open.id : (openNote?.notebook_id ?? null)
  const out: RankedItem[] = []
  const push = (i: Omit<RankedItem, "score"> & { group: Group; sub: number }) => {
    const m = match(i.label, q)
    if (m < 0 || (kind && i.kind !== kind)) return
    out.push({ ...i, score: m * 1000 + BASE[i.group] + i.sub })
  }

  for (const n of notes) {
    const same = nbId !== null && n.notebook_id === nbId
    const at = touched(n)
    // Vecinas de la nota abierta primero: ±1 casi seguro es "la anterior/siguiente".
    const d = openNote && same ? n.position - openNote.position : null
    push({
      kind: "nota",
      id: n.id,
      label: n.title,
      icon: null,
      group: same ? "aqui" : (now - Date.parse(at)) / H < RECENT_H ? "reciente" : "otros",
      hint: d === -1 ? "anterior" : d === 1 ? "siguiente" : same ? "este notebook" : ago(at, now),
      sub: d !== null ? 99 - 2 * Math.min(Math.abs(d), 49) + (d > 0 ? 1 : 0) : fresh(at, now),
    })
  }

  for (const b of snap.notebooks) {
    const last = notes
      .filter((n) => n.notebook_id === b.id)
      .reduce((m, n) => (touched(n) > m ? touched(n) : m), b.created_at)
    const same = b.id === nbId
    const penalty = b.status === "active" ? 0 : b.status === "paused" ? 30 : 60
    push({
      kind: "notebook",
      id: b.id,
      label: b.name,
      icon: b.icon,
      group: same ? "aqui" : (now - Date.parse(last)) / H < RECENT_H ? "reciente" : "otros",
      hint: same
        ? "notebook de esta nota"
        : b.status === "active"
          ? ago(last, now)
          : b.status === "paused"
            ? "pausado"
            : "terminado",
      sub: Math.max(fresh(last, now) - penalty, 0),
    })
  }

  // Hábitos: los de hoy (recordatorio `days`) o, con una nota abierta, los que cuentan lecturas.
  for (const h of snap.habits) {
    const due = h.days?.includes(today) ?? false
    const reads = h.tracks === "reads" && open?.kind === "nota"
    push({
      kind: "habito",
      id: h.id,
      label: h.name,
      icon: h.icon,
      group: due || reads ? "hoy" : "otros",
      hint: reads ? "cuenta lecturas" : due ? "toca hoy" : "",
      sub: reads ? 99 : due ? 50 : 0,
    })
  }
  push({
    kind: "habito",
    id: "*",
    label: "Todos los hábitos",
    icon: null,
    hint: "",
    group: "otros",
    sub: 99,
  })

  return out.toSorted((a, b) => b.score - a.score || a.label.localeCompare(b.label))
}
