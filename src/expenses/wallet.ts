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
// Un espacio separa miles sólo delante de tres cifras: "$25.000 10:30" es un monto y una hora.
const NUMBER = String.raw`\d{1,3}(?:['’\u00a0\u202f ]\d{3})+(?!\d)(?:[.,]\d{1,2}(?!\d))?|\d(?:[\d.,]*\d)?`
const BEFORE = new RegExp(`(${SIGN})\\s*\\$?\\s*(${NUMBER})`, "u")
const AFTER = new RegExp(`(${NUMBER})\\s*(${SIGN})`, "u")
const CARD = /(?:[•·*.…x]\s*)+(\d{4})(?!\d)/iu
// Un pago que no salió no es un gasto.
const FAILED = /rechaz|declin|denied|denegad|fail|falló|no se pudo|couldn.t|unable/iu
// Wallet también avisa promociones y saldos con un monto. Es un pago si nombra la tarjeta o lo dice así.
const PAID = new RegExp(
  String.raw`pagaste|pagou|compraste|you paid|(?:pago|compra|payment|purchase|reembolso|refund|devolución) (?:de|por|of|for) (?:${SIGN}|\d)`,
  "iu",
)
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
  const card = CARD.exec(all)?.[1] ?? null
  if (!found || (!card && !PAID.test(all))) return null
  return {
    ...found,
    type: REFUND.test(all) ? "income" : "expense",
    merchant: (inText ? title : text).trim(),
    card,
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

const REPOST_MS = 30_000
// La clave termina en la hora que trae la notificación (WalletNotifications.kt).
const splitKey = (key: string | null) => {
  const [, id, at] = /^(.*)\|(\d+)$/u.exec(key ?? "") ?? []
  return { id, at: Number(at) }
}

// Si Wallet reconstruye la notificación de un pago para actualizarla, Android le pone otra hora: la misma
// notificación, con el mismo monto y a los segundos, es el mismo pago.
export function isRepost(
  payment: Pick<Movement, "capture_key" | "amount" | "currency">,
  saved: Pick<Movement, "capture_key" | "amount" | "currency">[],
): boolean {
  const { id, at } = splitKey(payment.capture_key)
  return saved.some((other) => {
    const before = splitKey(other.capture_key)
    return (
      !!id &&
      before.id === id &&
      Math.abs(at - before.at) <= REPOST_MS &&
      other.amount === payment.amount &&
      other.currency === payment.currency
    )
  })
}
