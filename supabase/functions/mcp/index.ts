import { trmOn } from "@/investments/trm"
import { verifyBearerToken } from "../_shared/auth.ts"
import { createMcpHandler } from "./handler.ts"
import { createUserSession } from "./supabase.ts"

const supabaseUrl = Deno.env.get("SUPABASE_URL")
const anonKey =
  Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")
const resourceUrl = Deno.env.get("MCP_RESOURCE_URL")

if (!supabaseUrl || !anonKey) {
  throw new Error("Faltan SUPABASE_URL y SUPABASE_ANON_KEY/SUPABASE_PUBLISHABLE_KEY en el entorno")
}

const handler = createMcpHandler({
  supabaseUrl,
  resourceUrl,
  rateOn: trmOn,
  verifyToken: (jwt) => verifyBearerToken(supabaseUrl, anonKey, jwt),
  openSession: (jwt) => createUserSession(supabaseUrl, anonKey, jwt),
})

Deno.serve(handler)
