import { dayKey } from "@/core/lib/day-key"
import type { NoteRef, Snapshot } from "@/core/store/types"

// Días hasta que vuelve, según cuántas veces seguidas se supo. Fallarla la trae de nuevo hoy.
const STEPS = [1, 3, 7, 14, 30, 60]

// Una Flashcard es una nota `kind = 'flashcard'`: título = pregunta, contenido = respuesta (ADR 0010).
// Cuándo vuelve se deriva de `read_log.grade`, no se guarda.
// `due`: las que tocan hoy, las nunca vistas primero y después las que hace más que no se ven. La que
// se acaba de fallar queda última. `times`: cuántas veces se respondió.
export function flashcards(
  snap: Snapshot,
  now = new Date(),
): { all: NoteRef[]; due: (NoteRef & { times: number })[] } {
  const all = snap.notes
    .filter((n) => n.kind === "flashcard")
    .toSorted((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))

  const seen = new Map(all.map((c) => [c.id, { last: 0, streak: 0, times: 0 }]))
  const reads = snap.reads
    .map((r) => ({ ...r, at: Date.parse(r.read_at) }))
    .toSorted((a, b) => a.at - b.at)
  for (const { note_id, grade, at } of reads) {
    const card = seen.get(note_id)
    if (!card) continue
    card.last = at
    card.times++
    card.streak = grade === "correcto" ? card.streak + 1 : 0
  }

  const isDue = ({ id }: NoteRef) => {
    const { last, streak } = seen.get(id)!
    if (streak === 0) return true
    const back = new Date(last)
    back.setDate(back.getDate() + STEPS[Math.min(streak, STEPS.length) - 1])
    return dayKey(back) <= dayKey(now)
  }
  const due = all
    .filter(isDue)
    .toSorted(
      (a, b) =>
        seen.get(a.id)!.last - seen.get(b.id)!.last || a.created_at.localeCompare(b.created_at),
    )
    .map((c) => ({ ...c, times: seen.get(c.id)!.times }))
  return { all, due }
}
