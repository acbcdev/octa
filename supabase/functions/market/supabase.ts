// Direct @supabase/supabase-js import: Deno Edge Function outside src/ (explicit exception to ADR 0011).
import { createClient } from "@supabase/supabase-js"
import type { Database } from "@/core/types/database"
import type { MarketSession } from "./handler.ts"

// Todo corre con el JWT del usuario y la anon key, así RLS aplica. Sin `service_role`.
export function createMarketSession(
  supabaseUrl: string,
  anonKey: string,
  jwt: string,
): MarketSession {
  const db = createClient<Database>(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  })

  return {
    async load() {
      const { data, error } = await db
        .from("assets")
        // De `company` sólo hace falta su hora: entera pesa demasiado.
        .select("id, symbol, name, kind, price_at, company_at:company->>fetched_at")
        .is("deleted_at", null)
      if (error) throw error
      return data
    },
    async saveAsset(id, values) {
      const { error } = await db.from("assets").update(values).eq("id", id)
      if (error) throw error
    },
  }
}
