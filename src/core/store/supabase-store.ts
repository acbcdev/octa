import { getSupabase } from "@/core/lib/supabase"
import { allRows } from "@/core/store/all-rows"
import type { Note } from "@/core/types/database"
import type {
  AssetMatch,
  AssetQuote,
  Drawdown,
  MarketSeries,
  MarketRefresh,
  OAuthClient,
  Snapshot,
  Store,
  WriteInput,
  WriteResult,
  Writable,
} from "@/core/store/types"

// Los tipos de auth-js declaran `uri` y `logo_uri` obligatorios, pero la API puede omitirlos.
const mapOAuthClient = (c: {
  id: string
  name: string
  uri?: string
  logo_uri?: string
}): OAuthClient => ({
  id: c.id,
  name: c.name,
  uri: c.uri ?? "",
  logoUri: c.logo_uri ?? "",
})

// Adapter contra Supabase — el default (CONTEXT.md, "Stack cerrado").
//
// Ya no llama a las RPC `notebooks_page` ni `review_queue`: la derivación vive en `derive.ts` y la
// comparten los dos adapters (ADR 0011). Las funciones siguen en la DB, sin llamador — retirarlas
// es una migración, y una migración es un cambio de DB.
//
// Lo que sí sigue igual: RLS aplica (`supabase-js` habla PostgREST directo, sin ORM — ADR 0006),
// el borrado es lógico (ADR 0002) y read_log es append-only.

// Una función `market` sin desplegar ignora el pedido y refresca precios: eso no es una lista.
async function marketList<T>(body: object): Promise<T[]> {
  const { data, error } = await getSupabase().functions.invoke<T[]>("market", { body })
  if (error) throw error
  if (!Array.isArray(data)) throw new Error("La función market está desactualizada")
  return data
}

// PGRST205 = la tabla no existe: la app se publicó antes de correr su migración. El módulo nuevo queda
// vacío y el resto funciona igual.
async function untilMigrated<T>(rows: Promise<T[]>): Promise<T[]> {
  try {
    return await rows
  } catch (error) {
    if ((error as { code?: string }).code === "PGRST205") return []
    throw error
  }
}

export function supabaseStore(): Store {
  return {
    mode: "supabase",

    auth: {
      async getUser() {
        const { data } = await getSupabase().auth.getSession()
        return data.session ? { email: data.session.user.email ?? "" } : null
      },
      onChange(cb) {
        const { data } = getSupabase().auth.onAuthStateChange((_e, session) =>
          cb(session ? { email: session.user.email ?? "" } : null),
        )
        return () => data.subscription.unsubscribe()
      },
      async signIn(email) {
        // Sin emailRedirectTo: login por código OTP de 8 dígitos (no magic link). El `next`
        // (p. ej. /oauth/consent?authorization_id=…) vive en la URL y App navega al verificar.
        const { error } = await getSupabase().auth.signInWithOtp({ email })
        if (error) throw error
      },
      async verifyOtp(email, token) {
        const { error } = await getSupabase().auth.verifyOtp({ email, token, type: "email" })
        if (error) throw error
      },
      async signOut() {
        await getSupabase().auth.signOut()
        return true
      },
    },

    oauth: {
      async getAuthorizationDetails(authorizationId) {
        const { data, error } =
          await getSupabase().auth.oauth.getAuthorizationDetails(authorizationId)
        if (error) throw error
        if ("redirect_url" in data) return { redirectUrl: data.redirect_url }
        return {
          authorizationId: data.authorization_id,
          redirectUri: data.redirect_uri,
          client: mapOAuthClient(data.client),
          userEmail: data.user.email,
          scopes: data.scope.split(/\s+/).filter(Boolean),
        }
      },
      async approveAuthorization(authorizationId) {
        const { data, error } = await getSupabase().auth.oauth.approveAuthorization(
          authorizationId,
          { skipBrowserRedirect: true },
        )
        if (error) throw error
        return { redirectUrl: data.redirect_url }
      },
      async denyAuthorization(authorizationId) {
        const { data, error } = await getSupabase().auth.oauth.denyAuthorization(authorizationId, {
          skipBrowserRedirect: true,
        })
        if (error) throw error
        return { redirectUrl: data.redirect_url }
      },
      async listGrants() {
        const { data, error } = await getSupabase().auth.oauth.listGrants()
        if (error) throw error
        return data.map((g) => ({
          client: mapOAuthClient(g.client),
          scopes: g.scopes,
          grantedAt: g.granted_at,
        }))
      },
      async revokeGrant(clientId) {
        const { error } = await getSupabase().auth.oauth.revokeGrant({ clientId })
        if (error) throw error
      },
    },

    skills: {
      async list() {
        const { data, error } = await getSupabase().from("skills").select("*").order("created_at")
        if (error) throw error
        return data
      },
      async save({ id, ...values }) {
        const table = getSupabase().from("skills")
        const { data, error } = id
          ? await table.update(values).eq("id", id).select("*").single()
          : await table.insert(values).select("*").single()
        if (error)
          throw error.code === "23505" ? new Error("Ya existe un skill con ese nombre") : error
        return data
      },
      // Hard delete (ADR 0028).
      async remove(id) {
        const { error } = await getSupabase().from("skills").delete().eq("id", id)
        if (error) throw error
      },
    },

    // Las tablas vivas en paralelo. Los requests salen juntos y llegan juntos: en la
    // versión anterior eran seis queries encadenadas a lo largo del arranque, cada una con su
    // propio waterfall de React Query.
    async snapshot(): Promise<Snapshot> {
      const supabase = getSupabase()
      const [
        notebooks,
        notes,
        reads,
        habits,
        habitLog,
        assets,
        operations,
        saved,
        due,
        goals,
        goalLog,
        accounts,
        movements,
      ] = await Promise.all([
        supabase.from("notebooks").select("*").is("deleted_at", null),
        // Sin `content`: es el 99% del peso y sólo lo necesita la nota abierta.
        supabase
          .from("notes")
          .select("id, title, notebook_id, position, kind, created_at, updated_at")
          .is("deleted_at", null),
        allRows((from, to) =>
          supabase.from("read_log").select("note_id, read_at, grade").order("id").range(from, to),
        ),
        supabase.from("habits").select("*").is("deleted_at", null),
        supabase.from("habit_log").select("habit_id, day, amount, target"),
        supabase.from("assets").select("*").is("deleted_at", null),
        allRows((from, to) =>
          supabase
            .from("operations")
            .select("*")
            .is("deleted_at", null)
            // Sin un orden único, dos páginas pueden repetir o saltear filas.
            .order("id")
            .range(from, to),
        ),
        untilMigrated(
          allRows((from, to) =>
            supabase
              .from("saved_items")
              .select("*")
              .is("deleted_at", null)
              .order("id")
              .range(from, to),
          ),
        ),
        untilMigrated(
          allRows((from, to) =>
            supabase
              .from("due_items")
              .select("*")
              .is("deleted_at", null)
              .order("id")
              .range(from, to),
          ),
        ),
        untilMigrated(
          allRows((from, to) =>
            supabase.from("goals").select("*").is("deleted_at", null).order("id").range(from, to),
          ),
        ),
        untilMigrated(
          allRows((from, to) =>
            supabase
              .from("goal_log")
              .select("*")
              .is("deleted_at", null)
              .order("id")
              .range(from, to),
          ),
        ),
        untilMigrated(
          allRows((from, to) =>
            supabase
              .from("accounts")
              .select("*")
              .is("deleted_at", null)
              .order("created_at")
              .order("id")
              .range(from, to),
          ),
        ),
        untilMigrated(
          allRows((from, to) =>
            supabase
              .from("movements")
              .select("*")
              .is("deleted_at", null)
              .order("id")
              .range(from, to),
          ),
        ),
      ])
      const failed = [notebooks, notes, habits, habitLog, assets].find((r) => r.error)
      if (failed?.error) throw failed.error
      return {
        notebooks: notebooks.data ?? [],
        notes: notes.data ?? [],
        reads,
        habits: habits.data ?? [],
        habitLog: habitLog.data ?? [],
        assets: assets.data ?? [],
        operations,
        saved,
        due,
        goals,
        goalLog,
        accounts,
        movements,
      }
    },

    async note(id): Promise<Note> {
      const { data, error } = await getSupabase()
        .from("notes")
        .select("*")
        .eq("id", id)
        .is("deleted_at", null)
        .single()
      if (error) throw error
      return data
    },

    async save<E extends Writable>(
      entity: E,
      input: WriteInput[E],
      opts?: { create?: boolean },
    ): Promise<WriteResult[E]> {
      const supabase = getSupabase()
      const { id: givenId, ...values } = input as { id?: string } & Record<string, unknown>
      // Alta con id del cliente: el id viaja en la fila y deja de ser edición.
      const id = opts?.create ? undefined : givenId
      const row: Record<string, unknown> =
        opts?.create && givenId ? { ...values, id: givenId } : values

      if (entity === "habit_log") {
        // Upsert sobre la clave natural (habit_id, day) — el unique de la migración 0010.
        // La fila llega completa, con el `target` ya congelado por `derive.frozenTarget`.
        const { error } = await supabase
          .from("habit_log")
          .upsert(row as never, { onConflict: "habit_id,day" })
        if (error) throw error
        return undefined as WriteResult[E]
      }

      // Sólo `notes` devuelve la fila: el editor navega a la nota nueva sin volver a pedirla
      // (ADR 0008). La fila entera sale gratis en el mismo request.
      if (entity === "notes" && !id) {
        const { data, error } = await supabase
          .from("notes")
          .insert(row as never)
          .select("*")
          .single()
        if (error) throw error
        return data as WriteResult[E]
      }

      // Sin `id` es alta y `user_id` lo pone el default `auth.uid()`; con `id`, edición.
      // El cast de la tabla: en tiempo de tipos `entity` es una unión y el cliente no resuelve
      // `.eq("id", …)` contra una unión de Row. Las cuatro tablas tienen `id` y el runtime es
      // idéntico — acotarlo acá evita cuatro ramas que harían exactamente lo mismo.
      const table = supabase.from(entity as "notebooks")
      const { error } = id
        ? await table.update(row as never).eq("id", id)
        : await table.insert(row as never)
      // Una notificación ya guardada (o borrada después) choca con su clave: no hay nada que hacer.
      const repeated = error?.code === "23505" && entity === "movements" && !!values.capture_key
      if (error && !repeated) throw error
      return (entity === "movements" ? !repeated : undefined) as WriteResult[E]
    },

    // Borrado lógico: nunca DELETE (ADR 0002). Borrar un notebook no toca sus notas.
    async softDelete(entity, id) {
      const { error } = await getSupabase()
        .from(entity)
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", id)
      if (error) throw error
    },

    async importOperations(batch) {
      const { data, error } = await getSupabase().rpc("import_operations", { batch })
      if (error) throw error
      return data
    },

    async importedKeys() {
      const rows = await allRows((from, to) =>
        getSupabase()
          .from("operations")
          .select("import_key")
          .not("import_key", "is", null)
          .order("id")
          .range(from, to),
      )
      return rows.map((r) => r.import_key!)
    },

    // `invoke` manda el JWT de la sesión.
    async refreshMarket(force) {
      const { data, error } = await getSupabase().functions.invoke<MarketRefresh>("market", {
        body: { force },
      })
      if (error) throw error
      return data!
    },

    searchAssets: (query) => marketList<AssetMatch>({ search: query }),

    quoteAssets: (assets) =>
      marketList<AssetQuote>({ quotes: assets.map(({ symbol, kind }) => ({ symbol, kind })) }),

    async assetDrawdown({ symbol, kind }) {
      const [found] = await marketList<Drawdown>({ drawdown: { symbol, kind } })
      return found ?? null
    },

    marketSeries: (group) => marketList<MarketSeries>({ series: group }),

    // La carpeta tiene que ser el user_id: es lo que exige la policy de storage (migración 0004).
    async uploadNotebookIcon(file) {
      const supabase = getSupabase()
      const { data, error: authError } = await supabase.auth.getUser()
      if (authError || !data.user) throw authError ?? new Error("Sin sesión")
      // Sin extensión: el content-type lo guarda storage, y así no hay que sanear `file.name`.
      const path = `${data.user.id}/${crypto.randomUUID()}`
      const { error } = await supabase.storage.from("course-icons").upload(path, file)
      if (error) throw error
      return supabase.storage.from("course-icons").getPublicUrl(path).data.publicUrl
    },

    // Bucket 'notes-images' (migración 0005, creado para el import de Notion): mismo patrón
    // que uploadNotebookIcon. La carpeta tiene que ser el user_id: lo exige la policy.
    async uploadNoteImage(file) {
      const supabase = getSupabase()
      const { data, error: authError } = await supabase.auth.getUser()
      if (authError || !data.user) throw authError ?? new Error("Sin sesión")
      // Sin extensión: el content-type lo guarda storage, y así no hay que sanear `file.name`.
      const path = `${data.user.id}/${crypto.randomUUID()}`
      const { error } = await supabase.storage.from("notes-images").upload(path, file)
      if (error) throw error
      return supabase.storage.from("notes-images").getPublicUrl(path).data.publicUrl
    },
  }
}
