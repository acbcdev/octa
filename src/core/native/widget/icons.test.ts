import { describe, expect, it, vi } from "vitest"
import type { WidgetSummary } from "./summary"
import {
  classifyWidgetIcon,
  collectWidgetIconKeys,
  resolveWidgetIcons,
  type IconRenderSpec,
} from "./icons"

function makeSummary(
  habitIcons: (string | null)[],
  notebookIcons: (string | null)[],
): WidgetSummary {
  return {
    day: "2026-12-24",
    updatedAt: "2026-12-24T12:00:00.000Z",
    habits: {
      met: 0,
      total: habitIcons.length,
      items: habitIcons.map((icon, i) => ({
        id: `h-${i}`,
        name: `Habit ${i}`,
        icon,
        kind: "good",
        period: "day",
        metric: "check",
        total: 0,
        target: 1,
        pct: 0,
        status: "pending",
        valueText: "hoy",
        compactValueText: "hoy",
      })),
    },
    stats: {
      days: [],
      fullDays: 0,
      totalDays: 14,
      avgPct: 0,
      todayPct: 0,
      todayMet: 0,
      todayTotal: habitIcons.length,
    },
    review: { today: 0, goal: 3, streak: 0, met: false, pct: 0 },
    notebooks: notebookIcons.map((icon, i) => ({
      id: `n-${i}`,
      name: `Notebook ${i}`,
      icon,
      rounds: i,
    })),
  }
}

describe("collectWidgetIconKeys", () => {
  it("recolecta solo claves únicas no vacías de hábitos y notebooks", () => {
    const summary = makeSummary(
      ["lucide:Flame", null, "", "   ", "lucide:Book", "🚀"],
      ["lucide:Book", "https://cdn.example/a.png", null, "lucide:Flame"],
    )

    expect(collectWidgetIconKeys(summary)).toEqual([
      "lucide:Flame",
      "lucide:Book",
      "🚀",
      "https://cdn.example/a.png",
    ])
  })
})

describe("classifyWidgetIcon", () => {
  it("clasifica lucide sin tinte en blanco puro para tintado dinámico", () => {
    expect(classifyWidgetIcon("lucide:Book")).toEqual({
      kind: "lucide",
      name: "Book",
      color: "#ffffff",
    })
  })

  it("clasifica lucide con tinte usando el hex correspondiente de ICON_TINTS", () => {
    expect(classifyWidgetIcon("lucide:Flame|text-red-500")).toEqual({
      kind: "lucide",
      name: "Flame",
      color: "#fb2c36",
    })
    expect(classifyWidgetIcon("lucide:Leaf|text-green-500")).toEqual({
      kind: "lucide",
      name: "Leaf",
      color: "#00c950",
    })
  })

  it("clasifica emoji e imágenes y descarta presets inválidos o vacíos", () => {
    expect(classifyWidgetIcon("🔥")).toEqual({ kind: "emoji", value: "🔥" })
    expect(classifyWidgetIcon("https://cdn.example/icon.png")).toEqual({
      kind: "image",
      src: "https://cdn.example/icon.png",
    })
    expect(classifyWidgetIcon("data:image/png;base64,abc")).toEqual({
      kind: "image",
      src: "data:image/png;base64,abc",
    })
    expect(classifyWidgetIcon("lucide:NoExiste")).toBeNull()
    expect(classifyWidgetIcon("")).toBeNull()
  })
})

describe("resolveWidgetIcons", () => {
  it("deduplica claves compartidas, usa caché en memoria y pasa la intención correcta", async () => {
    const summary = makeSummary(
      ["lucide:Book", "lucide:Flame|text-red-500", "lucide:NoExiste"],
      ["lucide:Book", "🚀"],
    )
    const cache = new Map<string, string>()
    const rasterize = vi.fn(
      async (spec: IconRenderSpec) =>
        `png:${spec.kind}:${"name" in spec ? spec.name : "value" in spec ? spec.value : spec.src}`,
    )

    const first = await resolveWidgetIcons(summary, { cache, rasterize })
    expect(first).toEqual({
      "lucide:Book": "png:lucide:Book",
      "lucide:Flame|text-red-500": "png:lucide:Flame",
      "🚀": "png:emoji:🚀",
    })
    expect(rasterize).toHaveBeenCalledTimes(3)
    expect(rasterize).toHaveBeenCalledWith({ kind: "lucide", name: "Book", color: "#ffffff" })
    expect(rasterize).toHaveBeenCalledWith({ kind: "lucide", name: "Flame", color: "#fb2c36" })
    expect(rasterize).toHaveBeenCalledWith({ kind: "emoji", value: "🚀" })

    const second = await resolveWidgetIcons(summary, { cache, rasterize })
    expect(second).toEqual(first)
    expect(rasterize).toHaveBeenCalledTimes(3)
  })

  it("omite solo las claves que fallan, aplica cooldown corto y reintenta luego", async () => {
    const summary = makeSummary(["lucide:Book", "https://cdn.example/flaky.png"], [])
    const cache = new Map<string, string>()
    const failedAt = new Map<string, number>()
    let imageAttempt = 0
    const rasterize = vi.fn(async (spec: IconRenderSpec) => {
      if (spec.kind === "image") {
        imageAttempt += 1
        return imageAttempt === 1 ? null : "recovered-png"
      }
      return "book-png"
    })

    const first = await resolveWidgetIcons(summary, { cache, failedAt, now: 1_000, rasterize })
    expect(first).toEqual({ "lucide:Book": "book-png" })

    const duringCooldown = await resolveWidgetIcons(summary, {
      cache,
      failedAt,
      now: 10_000,
      rasterize,
    })
    expect(duringCooldown).toEqual({ "lucide:Book": "book-png" })
    expect(rasterize).toHaveBeenCalledTimes(2)

    const afterCooldown = await resolveWidgetIcons(summary, {
      cache,
      failedAt,
      now: 62_000,
      rasterize,
    })
    expect(afterCooldown).toEqual({
      "lucide:Book": "book-png",
      "https://cdn.example/flaky.png": "recovered-png",
    })
    expect(rasterize).toHaveBeenCalledTimes(3)
  })
})
