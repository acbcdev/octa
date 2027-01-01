// Tipos del schema frozen (CONTEXT.md + migrations/0001, 0003).
// Idealmente se regeneran contra el proyecto real:
//   supabase gen types typescript --project-id <id> > src/types/database.ts
// Mientras no exista el proyecto, van a mano — el schema está cerrado, no se inventa nada.

export type NotebookStatus = "active" | "paused" | "done"
export type NoteKind = "note" | "flashcard"
export type Grade = "correcto" | "parcial" | "incorrecto"
export type HabitKind = "good" | "bad"
export type HabitMetric = "check" | "count" | "time"
export type HabitPeriod = "day" | "week" | "month"

// Documento Tiptap (JSON). Se guarda tal cual en notes.content.
export type TiptapDoc = { type: "doc"; content?: unknown[] }

export type AssetKind = "stock" | "crypto"
export type DueCycle = "week" | "month" | "quarter" | "semester" | "year"
export type Currency = "USD" | "USDT" | "USDC" | "COP"
// Una fila lista para `import_operations` (migraciones 0019 y 0020): Activo y Operación juntos.
// En depósitos y retiros `kind`, `symbol` y `name` van en null.
export type ImportedOperation = {
  kind: AssetKind | null
  symbol: string | null
  name: string | null
  type: "buy" | "sell" | "dividend" | "deposit" | "withdrawal"
  day: string
  quantity: number | null
  price: number | null
  amount: number | null
  currency: Currency
  fee: number
  rate: number
  reason: string | null
  import_key: string
}

// Desde `day`, cada unidad vieja vale `ratio` nuevas.
export type Split = { day: string; ratio: number }

// Un valor por acción (o un número de acciones) como se presentó ese día: los splits posteriores a
// `filed` todavía no están adentro.
export type Filed = { val: number; filed: string }
export type FiscalYear = {
  end: string
  eps: Filed | null
  shares: Filed | null // promedio ponderado diluido
  dividend: Filed | null // por acción
  paysDividend: boolean
  netIncome: number | null
  cfo: number | null
  capex: number | null
  equity: number | null
  assetsCurrent: number | null
  liabilitiesCurrent: number | null
  // Deuda de largo plazo, con la parte que vence en el año. Las filas traídas antes no la tienen.
  debt?: number | null
  // Cierre sin ajustar del mes en que termina el año fiscal. Es dato de mercado de Alpaca: no puede
  // salir por MCP (docs/adr/0033-edge-function-market.md).
  close: { month: string; price: number } | null
}
// Datos anuales de una empresa (la columna `assets.company`). Sin 10-K, `years` está vacío.
export type Company = {
  source: string
  fetched_at: string
  sic: string | null // código de industria de la SEC
  years: FiscalYear[] // de más viejo a más nuevo
}

type Timestamps = {
  deleted_at: string | null
  created_at: string
}

export type Database = {
  public: {
    Tables: {
      notebooks: {
        Row: {
          id: string
          user_id: string
          name: string
          status: NotebookStatus
          started_at: string | null
          finished_at: string | null
          icon: string | null // 'lucide:Book' o URL de imagen subida
          source: string | null // dónde se estudió (ej. 'Platzi')
          area: string | null // tema/categoría del notebook
          imported: boolean
        } & Timestamps
        Insert: {
          id?: string
          user_id?: string // DB default auth.uid()
          name: string
          status?: NotebookStatus
          started_at?: string | null
          finished_at?: string | null
          icon?: string | null
          source?: string | null
          area?: string | null
          imported?: boolean
          deleted_at?: string | null
          created_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["notebooks"]["Insert"]>
        Relationships: []
      }
      notes: {
        Row: {
          id: string
          user_id: string
          notebook_id: string | null
          title: string
          content: TiptapDoc
          kind: NoteKind
          position: number
          imported: boolean
          updated_at: string
        } & Timestamps
        Insert: {
          id?: string
          user_id?: string // DB default auth.uid()
          notebook_id?: string | null
          title?: string
          content?: TiptapDoc
          kind?: NoteKind
          position?: number
          imported?: boolean
          // Postgres lo setea (default + trigger, migración 0013): llega en la fila devuelta.
          updated_at?: string
          deleted_at?: string | null
          created_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["notes"]["Insert"]>
        Relationships: []
      }
      read_log: {
        Row: {
          id: string
          user_id: string
          note_id: string
          read_at: string
          grade: Grade | null
        }
        Insert: {
          id?: string
          user_id?: string
          note_id: string
          read_at?: string
          grade?: Grade | null
        }
        Update: Partial<Database["public"]["Tables"]["read_log"]["Insert"]>
        Relationships: []
      }
      habits: {
        Row: {
          id: string
          user_id: string
          name: string
          icon: string | null // 'lucide:Dumbbell' o URL de imagen subida
          kind: HabitKind // good = piso, bad = techo
          metric: HabitMetric // 'time' en segundos, count/check en count (migración 0011)
          target: number
          period: HabitPeriod
          days: number[] | null // 0=dom … 6=sáb. Recordatorio, no regla (ADR 0009).
          tracks: "reads" | null // log derivado de read_log, no de habit_log (migración 0014)
        } & Timestamps
        Insert: {
          id?: string
          user_id?: string // DB default auth.uid()
          name: string
          icon?: string | null
          kind?: HabitKind
          metric?: HabitMetric
          target?: number
          period?: HabitPeriod
          days?: number[] | null
          tracks?: "reads" | null
          deleted_at?: string | null
          created_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["habits"]["Insert"]>
        Relationships: []
      }
      // Una fila por (habit_id, day) con la meta congelada — ADR 0009. Sin deleted_at: desmarcar
      // es amount = 0. En time son segundos (0011), en count/check son count.
      habit_log: {
        Row: {
          id: string
          user_id: string
          habit_id: string | null
          day: string // date en hora local del usuario (dayKey), no timestamptz
          amount: number
          target: number // la meta que regía ese día (segundos si time)
        }
        Insert: {
          id?: string
          user_id?: string
          habit_id: string
          day: string
          amount?: number
          target: number
        }
        Update: Partial<Database["public"]["Tables"]["habit_log"]["Insert"]>
        Relationships: []
      }
      // Metas (migración 0026). `unit`: 'count', 'time' (segundos) o una moneda ISO.
      goals: {
        Row: {
          id: string
          user_id: string
          name: string
          target: number
          unit: string
          habit_id: string | null // con hábito, el avance sale de su log y no de goal_log
          start_day: string
          end_day: string
        } & Timestamps
        Insert: {
          id?: string
          user_id?: string // DB default auth.uid()
          name: string
          target: number
          unit: string
          habit_id?: string | null
          start_day: string
          end_day: string
          deleted_at?: string | null
          created_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["goals"]["Insert"]>
        Relationships: []
      }
      // Avances cargados a mano. Negativo = retiro.
      goal_log: {
        Row: {
          id: string
          user_id: string
          goal_id: string
          day: string
          amount: number
        } & Timestamps
        Insert: {
          id?: string
          user_id?: string
          goal_id: string
          day: string
          amount: number
          deleted_at?: string | null
          created_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["goal_log"]["Insert"]>
        Relationships: []
      }
      // Overrides de built-ins (misma `name`) y skills del usuario (ADR 0028). Hard delete: sin deleted_at.
      skills: {
        Row: {
          id: string
          user_id: string
          name: string // slug [a-z0-9-], único por usuario
          description: string
          prompt: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          name: string
          description?: string
          prompt: string
          created_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["skills"]["Insert"]>
        Relationships: []
      }
      // Guardados de "Ver luego" (migración 0023). Siempre hay `text` o `image`.
      saved_items: {
        Row: {
          id: string
          user_id: string
          text: string // link, texto, o el pie de la imagen
          image: string | null // URL de la imagen subida
          seen_at: string | null // null = pendiente
        } & Timestamps
        Insert: {
          id?: string
          user_id?: string // DB default auth.uid()
          text?: string
          image?: string | null
          seen_at?: string | null
          deleted_at?: string | null
          created_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["saved_items"]["Insert"]>
        Relationships: []
      }
      // Suscripciones y fechas (migración 0025). Con `cycle` es una Suscripción y lleva monto y moneda.
      due_items: {
        Row: {
          id: string
          user_id: string
          name: string
          day: string // un día de cobro, o el día en que vence (dayKey)
          cycle: DueCycle | null // null = Fecha, no se repite sola
          amount: number | null
          currency: string | null // ISO 4217
          remind_days: number | null // días antes; null = sin aviso
        } & Timestamps
        Insert: {
          id?: string
          user_id?: string // DB default auth.uid()
          name: string
          day: string
          cycle?: DueCycle | null
          amount?: number | null
          currency?: string | null
          remind_days?: number | null
          deleted_at?: string | null
          created_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["due_items"]["Insert"]>
        Relationships: []
      }
      // Inversiones (migración 0018). Un cliente OAuth no puede escribir de `price` a `company`.
      assets: {
        Row: {
          id: string
          user_id: string
          symbol: string
          name: string
          kind: AssetKind
          price: number | null
          price_currency: string | null
          price_source: string | null
          price_at: string | null
          splits: Split[]
          company: Company | null
        } & Timestamps
        Insert: {
          id?: string
          user_id?: string // DB default auth.uid()
          symbol: string
          name: string
          kind: AssetKind
          price?: number | null
          price_currency?: string | null
          price_source?: string | null
          price_at?: string | null
          splits?: Split[]
          company?: Company | null
          deleted_at?: string | null
          created_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["assets"]["Insert"]>
        Relationships: []
      }
      operations: {
        Row: {
          id: string
          user_id: string
          day: string // date, sin hora
          currency: Currency
          fee: number // en `currency`
          rate: number // Tasa de compra: COP por dólar
          reason: string | null
          import_key: string | null // null = cargada a mano
        } & (
          | {
              asset_id: string
              type: "buy" | "sell"
              quantity: number
              price: number
              amount: null
            }
          | { asset_id: string; type: "dividend"; quantity: null; price: null; amount: number }
          | {
              asset_id: null
              type: "deposit" | "withdrawal"
              quantity: null
              price: null
              amount: number
            }
        ) &
          Timestamps
        Insert: {
          id?: string
          user_id?: string // DB default auth.uid()
          asset_id?: string | null
          type: "buy" | "sell" | "dividend" | "deposit" | "withdrawal"
          day: string
          quantity?: number | null
          price?: number | null
          amount?: number | null
          currency: Currency
          fee?: number
          rate: number
          reason?: string | null
          import_key?: string | null
          deleted_at?: string | null
          created_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["operations"]["Insert"]>
        Relationships: []
      }
      // Gastos (migración 0024). Los clientes OAuth no tienen acceso.
      accounts: {
        Row: {
          id: string
          user_id: string
          name: string
          currency: string // ISO 4217
          initial: number // Saldo inicial; negativo = se debe
          cards: string[] // últimos 4 dígitos
        } & Timestamps
        Insert: {
          id?: string
          user_id?: string // DB default auth.uid()
          name: string
          currency: string
          initial?: number
          cards?: string[]
          deleted_at?: string | null
          created_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["accounts"]["Insert"]>
        Relationships: []
      }
      movements: {
        Row: {
          id: string
          user_id: string
          type: "expense" | "income" | "transfer"
          day: string // date, sin hora
          amount: number // siempre positivo: el signo lo da `type`
          currency: string // ISO 4217
          account_id: string | null
          // Sólo en una transferencia. `to_*` en null = llegó lo mismo que salió.
          to_account_id: string | null
          to_amount: number | null
          to_currency: string | null
          category: string | null
          description: string
          card: string | null // los 4 dígitos que nombraba la notificación
          capture_key: string | null // null = cargado a mano
        } & Timestamps
        Insert: {
          id?: string
          user_id?: string // DB default auth.uid()
          type: "expense" | "income" | "transfer"
          day: string
          amount: number
          currency: string
          account_id?: string | null
          to_account_id?: string | null
          to_amount?: number | null
          to_currency?: string | null
          category?: string | null
          description?: string
          card?: string | null
          capture_key?: string | null
          deleted_at?: string | null
          created_at?: string
        }
        Update: Partial<Database["public"]["Tables"]["movements"]["Insert"]>
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: {
      // Migración 0019: devuelve las claves de Importación creadas.
      import_operations: {
        Args: { batch: ImportedOperation[] }
        Returns: string[]
      }
      review_queue: {
        Args: Record<string, never>
        Returns: Database["public"]["Tables"]["notes"]["Row"][]
      }
      notebook_progress: {
        Args: Record<string, never>
        Returns: { notebook_id: string; total: number; read: number }[]
      }
      notebooks_page: {
        Args: {
          q?: string
          status_filter?: NotebookStatus | null
          sort?: string
          page_size?: number
          page_offset?: number
        }
        Returns: (Database["public"]["Tables"]["notebooks"]["Row"] & {
          notes: number
          rounds: number
          last_read: string | null
          total_count: number
        })[]
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}

// Alias cómodos para el resto de la app.
export type Notebook = Database["public"]["Tables"]["notebooks"]["Row"]
export type Note = Database["public"]["Tables"]["notes"]["Row"]
export type ReadLog = Database["public"]["Tables"]["read_log"]["Row"]
export type Habit = Database["public"]["Tables"]["habits"]["Row"]
export type SkillRow = Database["public"]["Tables"]["skills"]["Row"]
export type SavedItem = Database["public"]["Tables"]["saved_items"]["Row"]
export type DueItem = Database["public"]["Tables"]["due_items"]["Row"]
export type Asset = Database["public"]["Tables"]["assets"]["Row"]
export type Operation = Database["public"]["Tables"]["operations"]["Row"]
export type Goal = Database["public"]["Tables"]["goals"]["Row"]
export type GoalLog = Database["public"]["Tables"]["goal_log"]["Row"]
export type Account = Database["public"]["Tables"]["accounts"]["Row"]
export type Movement = Database["public"]["Tables"]["movements"]["Row"]
export type HabitLog = Database["public"]["Tables"]["habit_log"]["Row"]
export type NotebookProgress =
  Database["public"]["Functions"]["notebook_progress"]["Returns"][number]
export type NotebookRow = Database["public"]["Functions"]["notebooks_page"]["Returns"][number]
