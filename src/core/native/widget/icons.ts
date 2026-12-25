import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { parseIcon, type IconTint } from "@/core/components/icon/icon-format"
import { PRESET_ICONS, type PresetIcon } from "@/core/components/icon/preset-icons"
import type { WidgetSummary } from "./summary"

const ICON_SIZE_PX = 64
const IMAGE_TIMEOUT_MS = 5000
const FAILURE_COOLDOWN_MS = 60_000
const PNG_PREFIX = "data:image/png;base64,"
const UNTINTED_LUCIDE_COLOR = "#ffffff"

// Hex equivalents of Tailwind v4's `*-500` palette for the closed ICON_TINTS set.
const ICON_TINT_HEX: Record<IconTint, string> = {
  "text-red-500": "#fb2c36",
  "text-orange-500": "#ff6900",
  "text-amber-500": "#fe9a00",
  "text-green-500": "#00c950",
  "text-sky-500": "#00a6f4",
  "text-violet-500": "#8e51ff",
  "text-pink-500": "#f6339a",
}

export type IconRenderSpec =
  | { kind: "lucide"; name: PresetIcon; color: string }
  | { kind: "emoji"; value: string }
  | { kind: "image"; src: string }

export type IconRasterizer = (spec: IconRenderSpec) => Promise<string | null>

export function collectWidgetIconKeys(summary: WidgetSummary): string[] {
  const seen = new Set<string>()
  const add = (raw: string | null | undefined) => {
    if (!raw || raw.trim().length === 0) return
    seen.add(raw)
  }
  for (const item of summary.habits.items) add(item.icon)
  for (const item of summary.notebooks) add(item.icon)
  return [...seen]
}

export function classifyWidgetIcon(raw: string): IconRenderSpec | null {
  const parsed = parseIcon(raw)
  if (parsed.kind === "empty") return null
  if (parsed.kind === "lucide") {
    return {
      kind: "lucide",
      name: parsed.name,
      color: parsed.tint ? ICON_TINT_HEX[parsed.tint] : UNTINTED_LUCIDE_COLOR,
    }
  }
  if (parsed.kind === "image") return { kind: "image", src: parsed.src }
  return { kind: "emoji", value: parsed.value }
}

function loadImage(src: string, crossOrigin: boolean): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    let settled = false
    const finish = (value: HTMLImageElement | null) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(value)
    }
    const timer = window.setTimeout(() => finish(null), IMAGE_TIMEOUT_MS)
    if (crossOrigin) img.crossOrigin = "anonymous"
    img.addEventListener("load", () => finish(img), { once: true })
    img.addEventListener("error", () => finish(null), { once: true })
    img.src = src
  })
}

function canvasToPngBase64(canvas: HTMLCanvasElement): string | null {
  try {
    const dataUrl = canvas.toDataURL("image/png")
    return dataUrl.startsWith(PNG_PREFIX) ? dataUrl.slice(PNG_PREFIX.length) : null
  } catch {
    return null
  }
}

function createSquareCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === "undefined") return null
  const canvas = document.createElement("canvas")
  canvas.width = ICON_SIZE_PX
  canvas.height = ICON_SIZE_PX
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  return { canvas, ctx }
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement) {
  const w = img.naturalWidth || img.width
  const h = img.naturalHeight || img.height
  if (w <= 0 || h <= 0) {
    ctx.drawImage(img, 0, 0, ICON_SIZE_PX, ICON_SIZE_PX)
    return
  }
  const scale = Math.max(ICON_SIZE_PX / w, ICON_SIZE_PX / h)
  const sw = ICON_SIZE_PX / scale
  const sh = ICON_SIZE_PX / scale
  const sx = (w - sw) / 2
  const sy = (h - sh) / 2
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, ICON_SIZE_PX, ICON_SIZE_PX)
}

type RasterizeTarget = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }

const RASTERIZERS: {
  [K in IconRenderSpec["kind"]]: (
    target: RasterizeTarget,
    spec: Extract<IconRenderSpec, { kind: K }>,
  ) => Promise<string | null>
} = {
  emoji: async ({ canvas, ctx }, spec) => {
    ctx.font = `${Math.round(ICON_SIZE_PX * 0.8)}px sans-serif`
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(spec.value, ICON_SIZE_PX / 2, ICON_SIZE_PX / 2 + 2)
    return canvasToPngBase64(canvas)
  },
  lucide: async ({ canvas, ctx }, spec) => {
    const Preset = PRESET_ICONS[spec.name]
    const markup = renderToStaticMarkup(
      createElement(Preset, {
        width: ICON_SIZE_PX,
        height: ICON_SIZE_PX,
        stroke: spec.color,
        strokeWidth: 2,
      }),
    )
    const svg = markup.includes("xmlns=")
      ? markup
      : markup.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')
    const img = await loadImage(
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
      false,
    )
    if (!img) return null
    ctx.drawImage(img, 0, 0, ICON_SIZE_PX, ICON_SIZE_PX)
    return canvasToPngBase64(canvas)
  },
  image: async ({ canvas, ctx }, spec) => {
    const isDataUrl = spec.src.startsWith("data:")
    const img = await loadImage(spec.src, !isDataUrl)
    if (!img) return null
    drawCover(ctx, img)
    return canvasToPngBase64(canvas)
  },
}

export async function rasterizeIcon(spec: IconRenderSpec): Promise<string | null> {
  const target = createSquareCanvas()
  if (!target) return null
  const fn = RASTERIZERS[spec.kind] as (
    t: RasterizeTarget,
    s: IconRenderSpec,
  ) => Promise<string | null>
  return fn(target, spec)
}

export async function resolveWidgetIcons(
  summary: WidgetSummary,
  options: {
    cache?: Map<string, string>
    failedAt?: Map<string, number>
    now?: number
    rasterize?: IconRasterizer
  } = {},
): Promise<Record<string, string>> {
  const cache = options.cache ?? new Map<string, string>()
  const failedAt = options.failedAt ?? new Map<string, number>()
  const now = options.now ?? Date.now()
  const rasterize = options.rasterize ?? rasterizeIcon
  const keys = collectWidgetIconKeys(summary)
  const result: Record<string, string> = {}

  await Promise.all(
    keys.map(async (key) => {
      const cached = cache.get(key)
      if (cached !== undefined) {
        result[key] = cached
        return
      }
      const lastFailure = failedAt.get(key)
      if (lastFailure !== undefined && now - lastFailure < FAILURE_COOLDOWN_MS) {
        return
      }
      const spec = classifyWidgetIcon(key)
      if (!spec) return
      let encoded: string | null = null
      try {
        encoded = await rasterize(spec)
      } catch {
        encoded = null
      }
      if (encoded) {
        failedAt.delete(key)
        cache.set(key, encoded)
        result[key] = encoded
      } else {
        failedAt.set(key, now)
      }
    }),
  )

  return result
}
