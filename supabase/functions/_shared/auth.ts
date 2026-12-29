// Direct @supabase/supabase-js import: Deno Edge Function outside src/ (explicit exception to ADR 0011).
import { createClient } from "@supabase/supabase-js"

export type VerifiedUser = { userId: string }

export function bearerToken(req: Request): string | null {
  return (
    req.headers
      .get("authorization")
      ?.match(/^Bearer\s+(\S.*)$/i)?.[1]
      .trim() ?? null
  )
}

export async function verifyBearerToken(
  supabaseUrl: string,
  anonKey: string,
  jwt: string,
): Promise<VerifiedUser | null> {
  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await authClient.auth.getUser(jwt)
  if (error || !data.user) return null
  return { userId: data.user.id }
}
