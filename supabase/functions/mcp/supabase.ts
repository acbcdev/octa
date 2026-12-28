// Direct @supabase/supabase-js import: Deno Edge Function outside src/ (explicit exception to ADR 0011).
import { createClient } from "@supabase/supabase-js"
import type { AgentView, Op } from "@/core/agent/tool"
import type { Database } from "@/core/types/database"
import type { ImportedOperation } from "@/investments/import"
import type { McpSession, VerifiedUser } from "./handler.ts"

const EMPTY_PENDING: ReadonlySet<string> = new Set<string>()

function must<T>(res: { data: T | null; error: { message?: string } | null }): T {
  if (res.error) {
    throw new Error(res.error.message ?? JSON.stringify(res.error))
  }
  return res.data as T
}

export async function verifyBearerToken(
  supabaseUrl: string,
  anonKey: string,
  jwt: string,
): Promise<VerifiedUser | null> {
  const authClient = createClient<Database>(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await authClient.auth.getUser(jwt)
  if (error || !data.user) return null
  return { userId: data.user.id }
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
        // No tool reads investments yet (.scratch/inversiones/issues/08-lectura-mcp.md).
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

  return { view, applyOp, importOperations }
}
