// `max_rows` de PostgREST (supabase/config.toml): de ahí para arriba corta sin avisar.
const PAGE = 1000

// Lo comparten el adapter de Supabase de la app y la Edge Function `mcp`.
export async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: Error | null }>,
): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1)
    if (error) throw error
    rows.push(...(data ?? []))
    if ((data?.length ?? 0) < PAGE) return rows
  }
}
