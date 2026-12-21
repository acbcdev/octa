import { CHATS_KEY } from "@/core/agent/chats"
import { APPROVAL_KEY, PROVIDER_KEY } from "@/core/agent/provider"
import { mapConcurrent } from "@/core/lib/map-concurrent"
import { LOCAL_STORE_PREFIX } from "@/core/store/local-store"
import type { NoteRef, Snapshot, Store } from "@/core/store/types"
import type { Note } from "@/core/types/database"

export type ExportedNote = NoteRef & { content: Note["content"] }

export type BackupPayload = Omit<Snapshot, "notes"> & {
  exportedAt: string
  notes: ExportedNote[]
}

export type ExportBackupOptions = {
  onProgress?: (done: number, total: number) => void
  concurrency?: number
  now?: () => Date
}

// 8 en paralelo: ~1.500 notas en serie serían minutos de round-trips.
const DEFAULT_CONCURRENCY = 8

// Exportación completa sobre el seam `Store` (ADR 0011): hidrata cada nota con su documento
// ProseMirror/Tiptap JSON (fuente de verdad, ADR 0018). Si falla `snapshot()` o cualquier
// `note(id)`, rechaza y nunca devuelve un respaldo parcial o truncado.
export async function exportBackup(
  store: Pick<Store, "snapshot" | "note">,
  options: ExportBackupOptions = {},
): Promise<BackupPayload> {
  const snap = await store.snapshot()
  const total = snap.notes.length
  const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY
  options.onProgress?.(0, total)

  let done = 0
  const notes = await mapConcurrent(snap.notes, concurrency, async (ref) => {
    const { content } = await store.note(ref.id)
    options.onProgress?.(++done, total)
    return { ...ref, content }
  })

  return {
    exportedAt: (options.now ?? (() => new Date()))().toISOString(),
    ...snap,
    notes,
  }
}

export type StorageCategory = {
  label: string
  bytes: number
}

export type StorageInspection = {
  rows: StorageCategory[]
  total: number
}

// Reglas centralizadas de clasificación de claves en localStorage:
// - Referencia constantes exportadas (`CHATS_KEY`, `PROVIDER_KEY`, `APPROVAL_KEY`, `LOCAL_STORE_PREFIX`).
// - `bita-timer` se mantiene como regla de prefijo documentada (no importa `TIMER_KEY` porque
//   `habit-timer.ts` mantiene su clave de almacenamiento privada).
// - `bita-pinned` cubre `v1` y las claves legacy (`bita-pinned-notebooks`, `bita-pinned-courses`).
const STORAGE_CATEGORIES: readonly [string, (key: string) => boolean][] = [
  ["Chats del Agente", (k) => k === CHATS_KEY],
  [
    "Proveedores y keys",
    (k) => k === PROVIDER_KEY || k === APPROVAL_KEY || k.startsWith("bita-agent"),
  ],
  ["Datos locales (notas)", (k) => k.startsWith(LOCAL_STORE_PREFIX)],
  ["Pins, índice y timer", (k) => /^bita-(pinned|nb-index|timer)/.test(k)],
]

const OTHER_CATEGORY_LABEL = "Preferencias y otros"

export function inspectStorage(storage: Storage): StorageInspection {
  const rows: StorageCategory[] = STORAGE_CATEGORIES.map(([label]) => ({ label, bytes: 0 }))
  let other = 0

  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (key === null) continue
    const bytes = (key.length + (storage.getItem(key)?.length ?? 0)) * 2
    const idx = STORAGE_CATEGORIES.findIndex(([, matches]) => matches(key))
    if (idx >= 0) rows[idx].bytes += bytes
    else other += bytes
  }

  const allRows = [...rows, { label: OTHER_CATEGORY_LABEL, bytes: other }]
  const total = allRows.reduce((sum, row) => sum + row.bytes, 0)
  return { rows: allRows, total }
}
