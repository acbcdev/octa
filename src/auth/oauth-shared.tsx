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

export function ScopePills({
  scopes,
  label,
  className,
}: {
  scopes: string[]
  label: string
  className?: string
}) {
  if (scopes.length === 0) return null
  return (
    <ul
      className={className ? `flex flex-wrap gap-1.5 ${className}` : "flex flex-wrap gap-1.5"}
      aria-label={label}
    >
      {scopes.map((scope) => (
        <li
          key={scope}
          className="rounded-pill bg-secondary px-2.5 py-0.5 font-mono text-xs text-secondary-foreground"
        >
          {scope}
        </li>
      ))}
    </ul>
  )
}
