// Direct @supabase/supabase-js import: Deno Edge Function outside src/ (explicit exception to ADR 0011).
import { createClient } from "@supabase/supabase-js"
import type { Database } from "@/core/types/database"
import type { MarketSession } from "./handler.ts"

// Todo corre con el JWT del usuario y la anon key, así RLS aplica. Sin `service_role`.
export function createMarketSession(
  supabaseUrl: string,
  anonKey: string,
  jwt: string,
  userId: string,
): MarketSession {
  const db = createClient<Database>(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  })

  return {
    async load() {
      const [assets, trm] = await Promise.all([
        db
          .from("assets")
          // De `company` sólo hace falta su hora: entera pesa demasiado.
          .select("id, symbol, name, kind, price_at, company_at:company->>fetched_at")
          .is("deleted_at", null),
        db.from("trm").select("fetched_at").maybeSingle(),
      ])
      if (assets.error) throw assets.error
      if (trm.error) throw trm.error
      return { assets: assets.data, trmAt: trm.data?.fetched_at ?? null }
    },
    async saveAsset(id, values) {
      const { error } = await db.from("assets").update(values).eq("id", id)
      if (error) throw error
    },
    async saveTrm(values) {
      const { error } = await db.from("trm").upsert({ user_id: userId, ...values })
      if (error) throw error
    },
  }
}
