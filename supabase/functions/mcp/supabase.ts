// Direct @supabase/supabase-js import: Deno Edge Function outside src/ (explicit exception to ADR 0011).
import { createClient } from "@supabase/supabase-js"
import type { AgentView, Op } from "@/core/agent/tool"
import { allRows } from "@/core/store/all-rows"
import type { Database, ImportedOperation } from "@/core/types/database"
import type { McpSession } from "./handler.ts"

const EMPTY_PENDING: ReadonlySet<string> = new Set<string>()

function must<T>(res: { data: T | null; error: { message?: string } | null }): T {
  if (res.error) {
    throw new Error(res.error.message ?? JSON.stringify(res.error))
  }
  return res.data as T
}

// Every query and write runs with the caller's Bearer JWT + anon key so RLS is enforced.
export function createUserSession(supabaseUrl: string, anonKey: string, jwt: string): McpSession {
  const db = createClient<Database>(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  })

  const view: AgentView = {
    async snapshot() {
      const [notebooks, notes, reads, habits, habitLog] = await Promise.all([
        db.from("notebooks").select("*").is("deleted_at", null),
        db
          .from("notes")
          .select("id, title, notebook_id, position, kind, created_at, updated_at")
          .is("deleted_at", null),
        db.from("read_log").select("note_id, read_at, grade"),
        db.from("habits").select("*").is("deleted_at", null),
        db.from("habit_log").select("habit_id, day, amount, target"),
      ])
      return {
        notebooks: must(notebooks),
        notes: must(notes),
        reads: must(reads),
        habits: must(habits),
        habitLog: must(habitLog),
        // Inversiones se lee aparte (`investments`), sólo para sus tools.
        assets: [],
        operations: [],
      }
    },
    async note(id: string) {
      return must(await db.from("notes").select("*").eq("id", id).is("deleted_at", null).single())
    },
    pending() {
      return EMPTY_PENDING
    },
  }

  async function applyOp(op: Op): Promise<void> {
    if (op.entity === "habit_log") {
      const { error } = await db
        .from("habit_log")
        .upsert(op.after as never, { onConflict: "habit_id,day" })
      if (error) throw new Error(error.message)
      return
    }

    const { id, ...values } = op.after as { id?: string } & Record<string, unknown>
    const table = db.from(op.entity as "notebooks")
    const isCreate = op.before === null
    const { error } = isCreate
      ? await table.insert(op.after as never)
      : await table.update(values as never).eq("id", id!)
    if (error) throw new Error(error.message)
  }

  // Una función SQL y no dos inserts: Activos y Operaciones entran en la misma transacción.
  async function importOperations(batch: ImportedOperation[]): Promise<string[]> {
    return must(await db.rpc("import_operations", { batch }))
  }

  async function investments() {
    const [assets, operations] = await Promise.all([
      db.from("assets").select("*").is("deleted_at", null),
      allRows((from, to) =>
        db
          .from("operations")
          .select("*")
          .is("deleted_at", null)
          // Sin un orden único, dos páginas pueden repetir o saltear filas.
          .order("id")
          .range(from, to),
      ),
    ])
    return { assets: must(assets), operations }
  }

  async function noteVersions(noteId: string) {
    // Tira si la nota está borrada: sus versiones no se leen.
    await view.note(noteId)
    return must(
      await db
        .from("note_versions")
        .select("id, created_at, content")
        .eq("note_id", noteId)
        .order("created_at", { ascending: false }),
    )
  }

  // La misma función SQL que usa la app (migración 0021).
  async function restoreNoteVersion(versionId: string): Promise<void> {
    const { error } = await db.rpc("restore_note_version", { version: versionId })
    if (error) throw new Error(error.message)
  }

  return { view, applyOp, importOperations, investments, noteVersions, restoreNoteVersion }
}
