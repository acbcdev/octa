import { expect, test } from "vitest"
import { cn, isMac } from "@/core/lib/utils"

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"
const IPAD = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)"
const WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"

test("isMac distingue mac de iOS y del resto", () => {
  expect(isMac(MAC)).toBe(true)
  expect(isMac(IPAD)).toBe(false)
  expect(isMac(WIN)).toBe(false)
})

test("cn conserva los tamaños del DS junto a un color", () => {
  expect(cn("text-stat", "text-signal")).toBe("text-stat text-signal")
  expect(cn("text-2xs", "text-muted-foreground")).toBe("text-2xs text-muted-foreground")
  expect(cn("text-display", "text-sm")).toBe("text-sm")
})

test("cn resuelve los conflictos de los espacios con safe area", () => {
  expect(cn("pt-4", "pt-safe-4")).toBe("pt-safe-4")
  expect(cn("bottom-safe-3", "bottom-4")).toBe("bottom-4")
  expect(cn("h-12", "h-bar")).toBe("h-bar")
})
