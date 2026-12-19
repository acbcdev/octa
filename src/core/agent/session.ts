import type { Snapshot, Store } from "@/core/store/types"
import { applyProposal, type Proposal } from "@/core/agent/proposal"
import { mapConcurrent } from "@/core/lib/map-concurrent"
import { opTargetKey, type Op } from "@/core/agent/tool"

// Estado de la sesión del Agente: la pila LIFO ÚNICA de turnos aplicados (en memoria; recargar la
// pierde). Solo el último turno se puede deshacer, reaplicando su `before` por el mismo camino
// que aplicó (`store.save`). Aprobar a mano (`apply`) y los turnos auto-aplicados del ticket 06
// (`pushApplied`) entran a la misma pila.
type Applied = { ops: Op[]; undo: Op[] }

export type UndoResult =
  | { status: "undone" }
  | { status: "empty" }
  // El estado actual difiere del `after` del turno: el caller avisa y ofrece `undo({ force: true })`.
  | { status: "changed"; labels: string[] }

export type Session = {
  // Aplica la Propuesta (ya con las ediciones del usuario) y la apila.
  apply(proposal: Proposal): Promise<void>
  // Apila un turno que ya se aplicó por otro camino. `undo` = las Ops inversas de `applyProposal`.
  pushApplied(ops: Op[], undo: Op[]): void
  canUndo(): boolean
  // Etiquetas del turno que revertiría `undo()`.
  last(): string[]
  undo(opts?: { force?: boolean }): Promise<UndoResult>
  clear(): void
}

// Lo que quedó escrito por el turno: por fila, los `after` mezclados en orden.
function expectedRows(ops: Op[]) {
  const rows = new Map<string, Op>()
  for (const op of ops) {
    const key = opTargetKey(op)
    const prev = rows.get(key)
    rows.set(key, prev ? { ...op, after: { ...prev.after, ...op.after } } : op)
  }
  return [...rows.values()]
}

async function currentRow(
  store: Store,
  snapshot: () => Promise<Snapshot>,
  op: Op,
): Promise<Record<string, unknown> | undefined> {
  const a = op.after as Record<string, unknown>
  if (op.entity === "notes") return store.note(a.id as string).catch(() => undefined) as never
  const snap = await snapshot()
  if (op.entity === "notebooks") return snap.notebooks.find((r) => r.id === a.id)
  if (op.entity === "habits") return snap.habits.find((r) => r.id === a.id)
  if (op.entity === "habit_log")
    return snap.habitLog.find((r) => r.habit_id === a.habit_id && r.day === a.day)
  return undefined
}

async function changedSince(store: Store, ops: Op[]): Promise<string[]> {
  const rows = expectedRows(ops)
  let snapshot: Promise<Snapshot> | undefined
  const loadSnapshot = () => (snapshot ??= store.snapshot())
  // Las lecturas son independientes; el resultado conserva el orden de las Ops.
  const matches = await mapConcurrent(rows, 8, async (op) => {
    const row = await currentRow(store, loadSnapshot, op)
    return (
      row !== undefined &&
      Object.entries(op.after).every(([k, v]) => JSON.stringify(row[k]) === JSON.stringify(v))
    )
  })
  return rows.filter((_, i) => !matches[i]).map((op) => op.label)
}

export function createSession(store: Store): Session {
  let stack: Applied[] = []

  const session: Session = {
    async apply(proposal) {
      // No atómico (known, ticket 03): si falla a mitad, lo ya aplicado queda sin apilar.
      const undo = await applyProposal(store, proposal)
      session.pushApplied(proposal.ops, undo)
    },
    pushApplied(ops, undo) {
      if (undo.length) stack.push({ ops, undo })
    },
    canUndo: () => stack.length > 0,
    last: () => stack.at(-1)?.ops.map((o) => o.label) ?? [],
    async undo({ force = false } = {}) {
      const top = stack.at(-1)
      if (!top) return { status: "empty" }
      if (!force) {
        // Solo las filas que el turno edita: las creaciones no se revierten ni se comparan.
        const labels = await changedSince(
          store,
          top.ops.filter((o) => o.before !== null),
        )
        if (labels.length) return { status: "changed", labels }
      }
      await applyProposal(store, { ops: top.undo })
      stack.pop()
      return { status: "undone" }
    },
    clear() {
      stack = []
    },
  }
  return session
}
