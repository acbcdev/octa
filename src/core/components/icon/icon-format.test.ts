import { formatIcon, parseIcon, stripIconTint, withIconTint } from "@/core/components/icon"

describe("parseIcon", () => {
  test("parsea presets lucide con y sin tinte", () => {
    expect(parseIcon("lucide:Book")).toEqual({ kind: "lucide", name: "Book" })
    expect(parseIcon("lucide:Flame|text-red-500")).toEqual({
      kind: "lucide",
      name: "Flame",
      tint: "text-red-500",
    })
  })

  test("descarta tintes desconocidos pero mantiene el preset válido", () => {
    expect(parseIcon("lucide:Book|text-no-existe")).toEqual({ kind: "lucide", name: "Book" })
    expect(parseIcon("lucide:Book|")).toEqual({ kind: "lucide", name: "Book" })
  })

  test("devuelve empty para presets inexistentes o claves de Object.prototype", () => {
    expect(parseIcon("lucide:NoExiste")).toEqual({ kind: "empty" })
    expect(parseIcon("lucide:constructor")).toEqual({ kind: "empty" })
    expect(parseIcon("lucide:toString")).toEqual({ kind: "empty" })
    expect(parseIcon("lucide:__proto__")).toEqual({ kind: "empty" })
    expect(parseIcon("lucide:")).toEqual({ kind: "empty" })
  })

  test("reconoce URLs http(s) y data:image/ como imagen", () => {
    expect(parseIcon("https://cdn.example/icon.png")).toEqual({
      kind: "image",
      src: "https://cdn.example/icon.png",
    })
    expect(parseIcon("http://localhost:3000/icon.webp")).toEqual({
      kind: "image",
      src: "http://localhost:3000/icon.webp",
    })
    expect(parseIcon("data:image/png;base64,iVBORw0KGgo=")).toEqual({
      kind: "image",
      src: "data:image/png;base64,iVBORw0KGgo=",
    })
  })

  test("parsea emojis y valores vacíos", () => {
    expect(parseIcon("🚀")).toEqual({ kind: "emoji", value: "🚀" })
    expect(parseIcon(null)).toEqual({ kind: "empty" })
    expect(parseIcon(undefined)).toEqual({ kind: "empty" })
    expect(parseIcon("")).toEqual({ kind: "empty" })
  })
})

describe("formatIcon", () => {
  test("serializa todas las variantes de ParsedIcon", () => {
    expect(formatIcon({ kind: "lucide", name: "Book" })).toBe("lucide:Book")
    expect(formatIcon({ kind: "lucide", name: "Book", tint: "text-sky-500" })).toBe(
      "lucide:Book|text-sky-500",
    )
    expect(formatIcon({ kind: "image", src: "data:image/webp;base64,abc" })).toBe(
      "data:image/webp;base64,abc",
    )
    expect(formatIcon({ kind: "emoji", value: "🔥" })).toBe("🔥")
    expect(formatIcon({ kind: "empty" })).toBeNull()
  })
})

describe("withIconTint / stripIconTint", () => {
  test("aplica, reemplaza y quita tintes sobre presets lucide", () => {
    expect(withIconTint("lucide:Book", "text-red-500")).toBe("lucide:Book|text-red-500")
    expect(withIconTint("lucide:Book|text-red-500", "text-sky-500")).toBe(
      "lucide:Book|text-sky-500",
    )
    expect(withIconTint("lucide:Book|text-red-500", null)).toBe("lucide:Book")
    expect(withIconTint("lucide:Book|text-red-500", undefined)).toBe("lucide:Book")
    expect(stripIconTint("lucide:Flame|text-amber-500")).toBe("lucide:Flame")
    expect(stripIconTint("lucide:Flame")).toBe("lucide:Flame")
  })

  test("deja intactos emojis, imágenes y vacíos", () => {
    expect(withIconTint("🚀", "text-red-500")).toBe("🚀")
    expect(stripIconTint("🚀")).toBe("🚀")
    expect(stripIconTint("data:image/png;base64,abc")).toBe("data:image/png;base64,abc")
    expect(stripIconTint(null)).toBeNull()
    expect(withIconTint("lucide:NoExiste", "text-red-500")).toBeNull()
  })
})
