export function formatOrigin(uri: string): string {
  const trimmed = uri.trim()
  if (!trimmed) return ""
  try {
    const { origin } = new URL(trimmed)
    // Esquemas custom (cursor://…) tienen origin opaco: el string "null".
    return origin === "null" ? trimmed : origin
  } catch {
    return trimmed
  }
}
