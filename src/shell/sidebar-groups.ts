import type { Notebook } from "@/core/types/database"
import { useSidebarPrefs, type Entry, type SidebarGroupId } from "@/core/hooks/use-sidebar-prefs"
import { usePinnedNotebookIds } from "@/notebooks/pinned-notebooks"

export type NotebookGroupId = Exclude<SidebarGroupId, "chats">

// Los grupos visibles, en el orden que eligió el usuario. Cada notebook vive en uno solo: fijado
// gana sobre activo, activo sobre reciente — sin eso aparecería duplicado en dos secciones. Con
// "Fijado" oculto, los fijados vuelven a su grupo natural en vez de desaparecer.
export function sidebarNotebookGroups(
  notebooks: Notebook[],
  pinnedIds: string[],
  order: Entry<SidebarGroupId>[],
) {
  const visible = order.filter((g) => g.visible).map((g) => g.id)
  const pinned = new Set(visible.includes("pinned") ? pinnedIds : [])
  const groups: Record<NotebookGroupId, Notebook[]> = {
    pinned: notebooks.filter((c) => pinned.has(c.id)),
    active: notebooks.filter((c) => c.status === "active" && !pinned.has(c.id)),
    // Mismo criterio que el sort "Recientes" de la lista de Notebooks (started_at desc, ver migración 0009),
    // acá recortado a un puñado.
    recent: notebooks
      .filter((c) => c.status !== "active" && !pinned.has(c.id))
      .toSorted((a, b) => (b.started_at ?? "").localeCompare(a.started_at ?? ""))
      .slice(0, 5),
  }
  return visible.flatMap((id) => (id === "chats" ? [] : [{ id, notebooks: groups[id] }]))
}

// Un solo lugar junta pins y preferencias: el sidebar, el drawer, el atajo G>1..9 y ⌘K tienen que
// ver los mismos notebooks en el mismo orden.
export function useSidebarNotebookGroups(notebooks: Notebook[]) {
  const pinnedIds = usePinnedNotebookIds()
  const [{ groups }] = useSidebarPrefs()
  return sidebarNotebookGroups(notebooks, pinnedIds, groups)
}

// Qué notebook abre cada dígito del atajo G>1..9, con la regla de ⌘1..9 del browser: 1-8 son
// posición en el sidebar y 9 es siempre el último, haya los que haya.
export function notebookJumps(notebooks: Notebook[]): [number, Notebook][] {
  const jumps: [number, Notebook][] = notebooks.slice(0, 8).map((c, i) => [i + 1, c])
  if (notebooks.length > 0) jumps.push([9, notebooks.at(-1)!])
  return jumps
}
