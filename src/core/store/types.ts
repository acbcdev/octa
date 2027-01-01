import type {
  Account,
  Asset,
  Database,
  DueItem,
  Goal,
  GoalLog,
  Notebook,
  Grade,
  Habit,
  HabitLog,
  ImportedOperation,
  Movement,
  Note,
  SkillRow,
  NoteKind,
  Operation,
  SavedItem,
  TiptapDoc,
} from "@/core/types/database"

// El seam de datos. Seis métodos, no veintidós.
//
// La primera versión tenía un método por query (`notebooksPage`, `listNotes`, `readLog`,
// `gradedReads`, …): 22 métodos con 22 call sites, uno a uno. Eso no era una abstracción sino
// una transliteración — el ancho de la interfaz era igual a la superficie de implementación, que
// es la definición de módulo shallow.
//
// Ahora el adapter hace UNA sola cosa: traer las filas vivas y escribirlas. Todo lo derivado
// —página de notebooks, cola de repaso, retención, racha— son funciones puras sobre el `Snapshot`
// (`derive.ts`), y las comparten los dos adapters. Agregar una pantalla nueva ya no agranda el
// seam: agrega una función pura.

export type StorageMode = "supabase" | "local"

// El tipo de sesión de la app. No el `Session` de @supabase/supabase-js, que traía 40 campos
// para que se leyera uno.
export type AuthUser = { email: string }

// Una nota SIN `content`. El documento Tiptap es el 99% del peso de la fila y no se necesita para
// listar, ordenar ni armar la cola — sólo para renderizar la nota abierta, que se pide aparte con
// `note(id)`. A ~1.500 notas, mandar el content en el snapshot serían megas por cada arranque.
export type NoteRef = Pick<
  Note,
  "id" | "title" | "notebook_id" | "position" | "kind" | "created_at" | "updated_at"
>

// Una fila cruda de read_log. `grade` sólo viene completo en flashcards.
export type ReadRow = { note_id: string; read_at: string; grade: Grade | null }

export type HabitLogRow = Pick<HabitLog, "habit_id" | "day" | "amount" | "target">

// Todo lo que la app necesita para pintar cualquier pantalla, menos el cuerpo de las notas.
//
// Sólo filas VIVAS: el adapter ya filtró `deleted_at is null`, que es la regla universal de
// CONTEXT.md ("Toda query filtra deleted_at is null"). Por eso ninguna función de `derive.ts`
// vuelve a chequear `deleted_at` — si tuviera que hacerlo, la regla estaría en dos lados.
//
// Cabe de sobra en el cliente: CONTEXT.md, "los datos son CHICOS" — 59 notebooks, ~1.500 títulos,
// ~1k filas de read_log al año. `useReadStats` y `useHabitLog` ya se bajaban su tabla entera y
// agregaban en JS; esto es esa decisión, aplicada parejo.
export type Snapshot = {
  notebooks: Notebook[]
  notes: NoteRef[]
  reads: ReadRow[]
  habits: Habit[]
  habitLog: HabitLogRow[]
  // Inversiones: vacíos en modo local, que no las soporta.
  assets: Asset[]
  operations: Operation[]
  saved: SavedItem[]
  due: DueItem[]
  goals: Goal[]
  goalLog: GoalLog[]
  // Gastos.
  accounts: Account[]
  movements: Movement[]
}

export const EMPTY_SNAPSHOT: Snapshot = {
  notebooks: [],
  notes: [],
  reads: [],
  habits: [],
  habitLog: [],
  assets: [],
  operations: [],
  saved: [],
  due: [],
  goals: [],
  goalLog: [],
  accounts: [],
  movements: [],
}

// Lo que respondió la función `market` (ADR 0033): cuántos datos guardó y cuáles no pudo traer.
export type MarketRefresh = { updated: number; failed: string[] }

// Lo que encuentra el buscador de Activos, y su cotización en USD con el cambio del día en %.
export type AssetMatch = Pick<Asset, "symbol" | "name" | "kind">
export type AssetQuote = Pick<Asset, "symbol" | "kind"> & { price: number; change: number }

// La mayor caída de un Activo desde un máximo hasta el cierre más bajo que le siguió.
export type Drawdown = {
  // En %, de 0 a 100.
  drop: number
  from: string
  to: string
  // El primer cierre que se miró.
  since: string
}

// Indicadores del mercado general que trae la función `market`: un cierre por día, del más viejo al
// más nuevo, unos seis años.
export type MarketSeries = {
  id:
    | "sp500"
    | "nasdaq"
    | "nikkei"
    | "gold"
    | "oil"
    | "vix"
    | "bond"
    | "dollar"
    | "tech"
    | "chips"
    | "telecom"
    | "health"
    | "financials"
    | "realEstate"
    | "discretionary"
    | "autos"
    | "staples"
    | "industrials"
    | "materials"
    | "energy"
    | "utilities"
    | "btc"
    | "eth"
    | "sol"
    | "greed"
  points: [day: string, value: number][]
}
// Cada vista de Mercado se pide por separado, al abrirla.
export type MarketGroup = "general" | "sectors" | "crypto"

// Las tablas a las que se escribe. `read_log` no está en `SoftDeletable` a propósito: es
// append-only, un repaso es un hecho absoluto (CONTEXT.md). `habit_log` tampoco: desmarcar es
// `amount = 0`, no borrar (ADR 0009).
export type Writable =
  | "notebooks"
  | "notes"
  | "read_log"
  | "habits"
  | "habit_log"
  | "assets"
  | "operations"
  | "saved_items"
  | "due_items"
  | "goals"
  | "goal_log"
  | "accounts"
  | "movements"
export type SoftDeletable =
  | "notebooks"
  | "notes"
  | "habits"
  | "operations"
  | "saved_items"
  | "due_items"
  | "goals"
  | "goal_log"
  | "accounts"
  | "movements"

export type NotebookInput = {
  id?: string
  name?: string
  status?: Notebook["status"]
  started_at?: string | null
  finished_at?: string | null
  icon?: string | null
  source?: string | null
  area?: string | null
}

export type NoteInput = {
  id?: string
  notebook_id?: string | null
  title?: string
  content?: TiptapDoc
  kind?: NoteKind
  position?: number
}

export type HabitInput = {
  id?: string
  name?: string
  icon?: string | null
  kind?: Habit["kind"]
  metric?: Habit["metric"]
  target?: number
  period?: Habit["period"]
  days?: number[] | null
  tracks?: Habit["tracks"]
}

// La fila de habit_log se escribe COMPLETA, con el `target` ya resuelto por quien llama
// (`frozenTarget` en derive.ts). El adapter no decide nada: escribe lo que le dan.
// Antes cada adapter resolvía el congelado por su cuenta y los dos no coincidían.
export type HabitDayInput = { habit_id: string; day: string; amount: number; target: number }

export type AssetInput = { id?: string; symbol?: string; name?: string; kind?: Asset["kind"] }
export type OperationInput = Omit<
  Database["public"]["Tables"]["operations"]["Update"],
  // `import_key` se fija al importar: editar la Operación no la cambia.
  "user_id" | "import_key" | "deleted_at" | "created_at"
>

export type SavedItemInput = {
  id?: string
  text?: string
  image?: string | null
  seen_at?: string | null
}

export type DueItemInput = Partial<
  Pick<DueItem, "id" | "name" | "day" | "cycle" | "amount" | "currency" | "remind_days">
>

export type GoalInput = {
  id?: string
  name?: string
  target?: number
  unit?: string
  habit_id?: string | null
  start_day?: string
  end_day?: string
}
export type GoalLogInput = { id?: string; goal_id: string; day: string; amount: number }
export type AccountInput = Partial<Pick<Account, "id" | "name" | "currency" | "initial" | "cards">>
// Con `capture_key` (viene de una notificación), guardar dos veces lo mismo no hace nada la segunda.
export type MovementInput = Partial<Omit<Movement, "user_id" | "deleted_at" | "created_at">>

export type WriteInput = {
  notebooks: NotebookInput
  notes: NoteInput
  read_log: { note_id: string; grade?: Grade | null }
  habits: HabitInput
  habit_log: HabitDayInput
  assets: AssetInput
  operations: OperationInput
  saved_items: SavedItemInput
  due_items: DueItemInput
  goals: GoalInput
  goal_log: GoalLogInput
  accounts: AccountInput
  movements: MovementInput
}

// Sólo `notes` devuelve la fila: el editor navega a la nota recién creada sin volver a pedirla
// (ADR 0008). El resto no la necesita y devolverla sería trabajo de más.
export type WriteResult = {
  notebooks: void
  notes: Note
  read_log: void
  habits: void
  habit_log: void
  assets: void
  operations: void
  saved_items: void
  due_items: void
  goals: void
  goal_log: void
  accounts: void
  // false = su `capture_key` ya estaba guardada, aunque el Movimiento se haya borrado.
  movements: boolean
}

export type SkillInput = { id?: string; name: string; description: string; prompt: string }

export type OAuthClient = {
  id: string
  name: string
  uri: string
  logoUri: string
}

export type OAuthAuthorizationRequest = {
  authorizationId: string
  redirectUri: string
  client: OAuthClient
  userEmail: string
  scopes: string[]
}

export type OAuthRedirect = { redirectUrl: string }

export type OAuthGrant = {
  client: OAuthClient
  scopes: string[]
  grantedAt: string
}

export type Store = {
  readonly mode: StorageMode

  auth: {
    getUser(): Promise<AuthUser | null>
    // Devuelve el unsubscribe. En local no hay nada que escuchar: no-op.
    onChange(cb: (user: AuthUser | null) => void): () => void
    signIn(email: string): Promise<void>
    verifyOtp(email: string, token: string): Promise<void>
    // Devuelve true si efectivamente se salió. En local sin env de Supabase no hay a dónde ir.
    signOut(): Promise<boolean>
  }

  // OAuth 2.1 Server de Supabase Auth (ADR 0030). En modo local no hay servidor OAuth:
  // `listGrants` devuelve `[]` y el resto falla con un mensaje claro en español.
  oauth: {
    getAuthorizationDetails(
      authorizationId: string,
    ): Promise<OAuthAuthorizationRequest | OAuthRedirect>
    approveAuthorization(authorizationId: string): Promise<OAuthRedirect>
    denyAuthorization(authorizationId: string): Promise<OAuthRedirect>
    listGrants(): Promise<OAuthGrant[]>
    revokeGrant(clientId: string): Promise<void>
  }

  // Skills del usuario (overrides + creados, ADR 0028). Fuera del Snapshot: no entran en ninguna
  // derivación. Hard delete. `save` sin `id` crea; con `id` edita. Nombre repetido tira Error.
  skills: {
    list(): Promise<SkillRow[]>
    save(input: SkillInput): Promise<SkillRow>
    remove(id: string): Promise<void>
  }

  snapshot(): Promise<Snapshot>
  note(id: string): Promise<Note>
  // `create: true` = alta con `input.id` ya elegido por el cliente (Borradores del Agente: el id
  // que el modelo vio es el definitivo). Sin la flag, `id` sigue significando edición.
  save<E extends Writable>(
    entity: E,
    input: WriteInput[E],
    opts?: { create?: boolean },
  ): Promise<WriteResult[E]>
  softDelete(entity: SoftDeletable, id: string): Promise<void>

  // Importación: crea los Activos que falten y sus Operaciones, todo o nada. Devuelve las claves
  // creadas; las que ya existían, aunque se hayan editado o borrado, se omiten.
  importOperations(batch: ImportedOperation[]): Promise<string[]>
  // Las claves de todo lo importado, también de lo que se borró: es lo que `importOperations` omite.
  importedKeys(): Promise<string[]>

  // Precios (ADR 0033): los trae el servidor y quedan en el Snapshot. Actualiza los que tengan más de
  // 15 minutos, o todos con `force`. Lo que falla conserva su valor anterior.
  refreshMarket(force: boolean): Promise<MarketRefresh>
  // Para agregar un Activo: acciones de EE. UU. y crypto que coinciden, y cuánto valen ahora. Lo que
  // no tiene cotización no vuelve.
  searchAssets(query: string): Promise<AssetMatch[]>
  quoteAssets(assets: Pick<Asset, "symbol" | "kind">[]): Promise<AssetQuote[]>
  // null = no hay historia que mirar.
  assetDrawdown(asset: Pick<Asset, "symbol" | "kind">): Promise<Drawdown | null>
  // El mercado general. La serie que no se pudo traer no vuelve.
  marketSeries(group: MarketGroup): Promise<MarketSeries[]>

  uploadNotebookIcon(file: Blob): Promise<string>
  // Imagen pegada en el editor de notas: URL pública (Supabase, bucket 'notes-images') o data
  // URL (local). Tira Error con mensaje en español — el editor lo muestra con toast.
  uploadNoteImage(file: File): Promise<string>
}
