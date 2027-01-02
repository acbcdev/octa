import { useState } from "react"
import type { LucideIcon } from "lucide-react"
import {
  ArrowDownLeft,
  ArrowLeftRight,
  Briefcase,
  Building2,
  Car,
  CreditCard,
  GraduationCap,
  HeartPulse,
  Home,
  Laptop,
  Plane,
  Receipt,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
} from "lucide-react"
import { cn } from "@/core/lib/utils"
import type { Movement } from "@/core/types/database"
import { money } from "@/expenses/format"
import type { CategorySpend } from "@/expenses/ledger"

export const FOCUS = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
export const NO_CATEGORY = "Sin categoría"

export function categoryIcon(
  category: string | null | undefined,
  type?: Movement["type"],
): LucideIcon {
  if (type === "transfer") return ArrowLeftRight
  const key = (category ?? "").toLowerCase()
  if (key.includes("sueldo") || key.includes("nómina") || key.includes("freelance"))
    return Briefcase
  if (key.includes("interés") || key.includes("interes") || key.includes("dividendo"))
    return TrendingUp
  if (key.includes("reembolso")) return RefreshCw
  if (type === "income") return ArrowDownLeft
  if (key.includes("comida") || key.includes("restaurante") || key.includes("café")) return Utensils
  if (key.includes("mercado") || key.includes("super")) return ShoppingBag
  if (key.includes("transporte") || key.includes("uber") || key.includes("gasolina")) return Car
  if (key.includes("casa") || key.includes("arriendo") || key.includes("hospedaje")) return Home
  if (key.includes("salud") || key.includes("farmacia") || key.includes("medic")) return HeartPulse
  if (key.includes("ocio") || key.includes("regalo")) return Sparkles
  if (key.includes("viaje") || key.includes("vuelo")) return Plane
  if (key.includes("impuesto")) return Receipt
  if (key.includes("educaci") || key.includes("libro")) return GraduationCap
  if (key.includes("infra") || key.includes("equipo")) return Laptop
  return Tag
}

export function accountIcon(name: string, cards: string[]): LucideIcon {
  const key = name.toLowerCase()
  if (key.includes("efectivo") || key.includes("caja")) return Wallet
  if (
    key.includes("crédito") ||
    key.includes("credito") ||
    key.includes("tarjeta") ||
    cards.length > 0
  )
    return CreditCard
  return Building2
}

export function splitMoney(amount: number, currency: string): { whole: string; decimal: string } {
  const formatted = money(amount, currency)
  const match = /^(.*?)([.,]\d{2})$/.exec(formatted)
  if (!match) return { whole: formatted, decimal: "" }
  return { whole: match[1], decimal: match[2] }
}

// Preview en vivo de la cuenta (luminancia pura, sin bordes ruidosos).
export function AccountCardPreview({
  name,
  currency,
  initial,
  cards,
  className,
}: {
  name: string
  currency: string
  initial: number | null
  cards: string[]
  className?: string
}) {
  const Icon = accountIcon(name, cards)
  const last4 = cards[0]
  const displayAmount = initial === null ? "—" : money(initial, currency)

  return (
    <div
      className={cn(
        "@container flex aspect-[2.1/1] w-full flex-col justify-between rounded-xl bg-hero p-5 shadow-card",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-fg-secondary">
            <Icon className="size-3.5" />
          </span>
          <span className="truncate text-sm font-medium">{name.trim() || "Nueva cuenta"}</span>
        </div>
        <span className="shrink-0 font-mono text-2xs tracking-wide text-muted-foreground">
          {currency}
        </span>
      </div>

      <div className="flex items-baseline justify-between gap-3">
        <span
          className={cn(
            "min-w-0 truncate font-mono text-[length:min(var(--text-xl),9.5cqw)] tracking-tight tabular-nums",
            initial !== null && initial < 0 && "text-destructive",
          )}
          style={{ fontWeight: "var(--stat-weight)" }}
        >
          {displayAmount}
        </span>
        {last4 && (
          <span className="shrink-0 font-mono text-xs tracking-widest text-muted-foreground tabular-nums">
            ··{last4}
          </span>
        )}
      </div>
    </div>
  )
}

// Donut fino conmutable (Gastos monocromo / Ingresos verde) + barras clickeables para filtrar.
export function CategoryDonut({
  rows,
  currency,
  kind,
  selectedCategories,
  onToggle,
}: {
  rows: CategorySpend[]
  currency: string
  kind: "expense" | "income"
  selectedCategories: string[]
  onToggle: (category: string) => void
}) {
  const [hovered, setHovered] = useState<string | null>(null)
  const total = rows.reduce((acc, c) => acc + c.amount, 0) || 1
  const r = 52
  const c = 2 * Math.PI * r
  const strokeVar = kind === "income" ? "var(--signal)" : "var(--foreground)"

  let offset = 0
  const slices = rows.map((cat, idx) => {
    const label = cat.category ?? NO_CATEGORY
    const share = cat.amount / total
    const len = Math.max(share * c - 3, 2)
    const slice = {
      ...cat,
      label,
      share,
      dashArray: `${len} ${c}`,
      dashOffset: -offset,
      opacity: Math.max(0.24, 1 - idx * 0.16),
    }
    offset += share * c
    return slice
  })

  const activeLabel = hovered ?? selectedCategories[0] ?? null
  const focused = slices.find((s) => s.label === activeLabel)

  return (
    <div className="flex flex-col gap-5">
      <div className="relative mx-auto grid size-32 place-items-center">
        <svg viewBox="0 0 128 128" className="size-full -rotate-90" aria-hidden="true">
          <circle cx="64" cy="64" r={r} fill="none" stroke="var(--track)" strokeWidth="7" />
          {slices.map((s) => {
            const isSel = selectedCategories.includes(s.label)
            const isHov = hovered === s.label
            const dimmed = selectedCategories.length > 0 && !isSel && !isHov
            return (
              <circle
                key={s.label}
                cx="64"
                cy="64"
                r={r}
                fill="none"
                stroke={strokeVar}
                strokeWidth={isSel || isHov ? 10 : 7}
                strokeDasharray={s.dashArray}
                strokeDashoffset={s.dashOffset}
                style={{
                  opacity: dimmed ? 0.14 : s.opacity,
                  transition: "stroke-width 160ms ease-out, opacity 160ms ease-out",
                }}
                className="cursor-pointer"
                onMouseEnter={() => setHovered(s.label)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onToggle(s.label)}
              />
            )
          })}
        </svg>
        <div className="pointer-events-none absolute inset-4 flex flex-col items-center justify-center text-center">
          <span className="max-w-full truncate text-2xs text-muted-foreground">
            {focused ? focused.label : kind === "income" ? "Entradas" : "Salidas"}
          </span>
          <span
            className={cn(
              "font-mono text-xs font-medium tabular-nums",
              kind === "income" && "text-signal",
            )}
          >
            {focused ? `${Math.round(focused.share * 100)}%` : `${rows.length}`}
          </span>
        </div>
      </div>

      <ul aria-label="Categorías" className="-mx-2 flex flex-col gap-1.5">
        {slices.slice(0, 6).map((s) => {
          const Icon = categoryIcon(s.category, kind)
          const active = selectedCategories.includes(s.label)
          return (
            <li key={s.label}>
              <button
                type="button"
                aria-pressed={active}
                onMouseEnter={() => setHovered(s.label)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onToggle(s.label)}
                className={cn(
                  "flex w-full min-w-0 cursor-pointer flex-col gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-muted/70 aria-pressed:bg-muted max-md:py-2",
                  FOCUS,
                )}
              >
                <span className="flex items-center gap-2">
                  <Icon
                    className={cn(
                      "size-3.5 shrink-0",
                      kind === "income" ? "text-signal" : "text-muted-foreground",
                    )}
                  />
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate",
                      !s.category && "text-muted-foreground",
                    )}
                  >
                    {s.label}
                  </span>
                  <span className="shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
                    {Math.round(s.share * 100)}%
                  </span>
                  <span
                    className={cn(
                      "shrink-0 font-mono tabular-nums whitespace-nowrap",
                      kind === "income" ? "text-signal" : "text-fg-secondary",
                    )}
                  >
                    {kind === "income" && "+"}
                    {money(s.amount, currency)}
                  </span>
                </span>
                <span aria-hidden className="h-0.5 w-full overflow-hidden rounded-xs bg-track">
                  <span
                    className={cn(
                      "block h-full rounded-xs",
                      kind === "income" ? "bg-signal" : "bg-foreground/80",
                    )}
                    style={{ width: `${Math.max(4, s.share * 100)}%` }}
                  />
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
