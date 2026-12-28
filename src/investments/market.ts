// Reglas de los datos de mercado que comparten la app y la Edge Function `market` (ADR 0033).

// Lo que vale un precio antes de pedirlo de nuevo (spec de Inversiones).
export const STALE_MS = 15 * 60_000

// Los resultados de una empresa cambian una vez al año.
export const COMPANY_STALE_MS = 7 * 24 * 60 * 60_000
