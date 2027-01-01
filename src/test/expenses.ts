import type { Account, Movement } from "@/core/types/database"

export const account = (over: Partial<Account> = {}): Account => ({
  id: crypto.randomUUID(),
  user_id: "u",
  name: "Banco",
  currency: "COP",
  initial: 0,
  cards: [],
  deleted_at: null,
  created_at: "2026-01-01T00:00:00Z",
  ...over,
})

export const movement = (over: Partial<Movement> = {}): Movement => ({
  id: crypto.randomUUID(),
  user_id: "u",
  type: "expense",
  day: "2026-12-10",
  amount: 1,
  currency: "COP",
  account_id: null,
  to_account_id: null,
  to_amount: null,
  to_currency: null,
  category: null,
  description: "",
  card: null,
  capture_key: null,
  deleted_at: null,
  created_at: "2026-12-10T12:00:00Z",
  ...over,
})
