import { trmOn } from "@/investments/trm"
import { verifyBearerToken } from "../_shared/auth.ts"
import { createMarketHandler } from "./handler.ts"
import { createMarketSession } from "./supabase.ts"

const supabaseUrl = Deno.env.get("SUPABASE_URL")
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")

if (!supabaseUrl || !anonKey) {
  throw new Error("Faltan SUPABASE_URL y SUPABASE_ANON_KEY/SUPABASE_PUBLISHABLE_KEY en el entorno")
}

const handler = createMarketHandler({
  verifyToken: (jwt) => verifyBearerToken(supabaseUrl, anonKey, jwt),
  openSession: (jwt, userId) => createMarketSession(supabaseUrl, anonKey, jwt, userId),
  fetch,
  // Secretos del servidor. Si faltan, fallan sólo las acciones: Alpaca responde 401.
  alpaca: {
    key: Deno.env.get("ALPACA_KEY_ID") ?? "",
    secret: Deno.env.get("ALPACA_SECRET_KEY") ?? "",
  },
  // La SEC pide un contacto. Sin el secreto no se le pide nada y los resultados salen como fallo.
  secUserAgent: Deno.env.get("SEC_USER_AGENT") ?? "",
  rateOn: trmOn,
  now: () => new Date(),
})

Deno.serve(handler)
