import { dayKey } from "@/core/lib/day-key"
import type { WalletNotice } from "@/core/native/wallet"
import type { Snapshot } from "@/core/store/types"
import type { Movement } from "@/core/types/database"
import { parseAmount } from "@/expenses/format"
import { accountOf, defaultCurrency, usualCategory } from "@/expenses/ledger"

// Lee las notificaciones de pago de Google Wallet: el comercio en un renglón y, en el otro, el monto y la
// tarjeta ("$25.000 con Visa •••• 1234"). Google no documenta ese texto y cambia con el idioma, así que
// se busca el monto y no una frase fija. Vive en la web y no en el APK: corregirlo no pide otro APK.

const SYMBOLS: Record<string, string> = {
  US$: "USD",
  U$S: "USD",
  R$: "BRL",
  "S/": "PEN",
  "€": "EUR",
  "£": "GBP",
  COP$: "COP",
  MX$: "MXN",
  CA$: "CAD",
}
const SIGN = String.raw`US\$|U\$S|R\$|S\/|COP\$|MX\$|CA\$|[$€£]|\b[A-Z]{3}\b`
const NUMBER = String.raw`\d(?:[\d.,'’\u00a0\u202f ]*\d)?`
const BEFORE = new RegExp(`(${SIGN})\\s*\\$?\\s*(${NUMBER})`, "u")
const AFTER = new RegExp(`(${NUMBER})\\s*(${SIGN})`, "u")
const CARD = /(?:[•·*.…x]\s*)+(\d{4})(?!\d)/iu
// Un pago que no salió no es un gasto.
const FAILED = /rechaz|declin|denied|denegad|fail|falló|no se pudo|couldn.t|unable/iu
const REFUND = /reembols|refund|devoluci/iu

const KNOWN = new Set(Intl.supportedValuesOf("currency"))

// El monto y su moneda; null en la moneda = un "$" a secas, que puede ser de varias.
function findAmount(text: string): { amount: number; currency: string | null } | null {
  for (const [pattern, sign, number] of [
    [BEFORE, 1, 2],
    [AFTER, 2, 1],
  ] as const) {
    const match = pattern.exec(text)
    if (!match) continue
    const currency = SYMBOLS[match[sign]] ?? (match[sign] === "$" ? null : match[sign])
    if (currency && !KNOWN.has(currency)) continue
    const amount = parseAmount(match[number])
    if (amount) return { amount, currency }
  }
  return null
}

export type Payment = {
  type: "expense" | "income"
  amount: number
  currency: string | null
  merchant: string
  card: string | null
}

export function readPayment({ title, text }: Pick<WalletNotice, "title" | "text">): Payment | null {
  const all = `${title}\n${text}`
  if (FAILED.test(all)) return null
  // Sin los dígitos de la tarjeta, que también son un número.
  const plain = (line: string) => line.replace(CARD, "")
  const inText = findAmount(plain(text))
  const found = inText ?? findAmount(plain(title))
  if (!found) return null
  return {
    ...found,
    type: REFUND.test(all) ? "income" : "expense",
    merchant: (inText ? title : text).trim(),
    card: CARD.exec(all)?.[1] ?? null,
  }
}

export type Captured = Pick<
  Movement,
  | "id"
  | "type"
  | "day"
  | "amount"
  | "currency"
  | "account_id"
  | "category"
  | "description"
  | "card"
  | "capture_key"
>

export function toMovement(
  notice: WalletNotice,
  { accounts, movements }: Pick<Snapshot, "accounts" | "movements">,
): Captured | null {
  const payment = readPayment(notice)
  if (!payment) return null
  const { type, amount, card, merchant } = payment
  const account = accountOf({ account_id: null, card }, accounts)
  return {
    id: crypto.randomUUID(),
    type,
    day: dayKey(new Date(notice.at)),
    amount,
    currency: payment.currency ?? account?.currency ?? defaultCurrency(accounts),
    account_id: account?.id ?? null,
    category: type === "expense" ? usualCategory(merchant, movements) : null,
    description: merchant,
    card,
    capture_key: notice.key,
  }
}
