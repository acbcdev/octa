import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import capacitorConfig from "../capacitor.config"
import { prepareAndroidOffline } from "./prepare-android-offline.mjs"

const tempDirs: string[] = []

async function makeTempDir() {
  const dir = await mkdtemp(path.join(tmpdir(), "octa-offline-"))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe("prepareAndroidOffline", () => {
  it("injects the default production URL matching capacitor.config.ts when CAPACITOR_SERVER_URL is unset", async () => {
    const prev = process.env.CAPACITOR_SERVER_URL
    delete process.env.CAPACITOR_SERVER_URL
    try {
      const outDir = await makeTempDir()
      const result = await prepareAndroidOffline({ outDir })
      const html = await readFile(path.join(outDir, "offline.html"), "utf8")
      const indexHtml = await readFile(path.join(outDir, "index.html"), "utf8")

      expect(capacitorConfig.server?.errorPath).toBe("offline.html")
      expect(result.url).toBe(capacitorConfig.server?.url)
      expect(result.url).toBe("https://octa.acbc.dev/")
      expect(html).toContain('"https://octa.acbc.dev/"')
      expect(html).not.toContain("__CAPACITOR_SERVER_URL__")
      expect(indexHtml.length).toBeGreaterThan(0)
    } finally {
      if (prev !== undefined) process.env.CAPACITOR_SERVER_URL = prev
    }
  })

  it("injects a custom CAPACITOR_SERVER_URL from env and preserves an existing index.html", async () => {
    const prev = process.env.CAPACITOR_SERVER_URL
    process.env.CAPACITOR_SERVER_URL = "https://staging.octa.acbc.dev/"
    try {
      const outDir = await makeTempDir()
      const existingIndex = "<!doctype html><html><body>existing build</body></html>"
      await writeFile(path.join(outDir, "index.html"), existingIndex, "utf8")

      const result = await prepareAndroidOffline({ outDir })
      const html = await readFile(path.join(outDir, "offline.html"), "utf8")
      const indexHtml = await readFile(path.join(outDir, "index.html"), "utf8")

      expect(result.url).toBe("https://staging.octa.acbc.dev/")
      expect(html).toContain('"https://staging.octa.acbc.dev/"')
      expect(html).not.toContain("__CAPACITOR_SERVER_URL__")
      expect(indexHtml).toBe(existingIndex)
    } finally {
      if (prev === undefined) delete process.env.CAPACITOR_SERVER_URL
      else process.env.CAPACITOR_SERVER_URL = prev
    }
  })

  it("produces a 100% self-contained dark offline page with inline SVG and explicit retry navigation", async () => {
    const outDir = await makeTempDir()
    const { html } = await prepareAndroidOffline({
      outDir,
      serverUrl: "https://preview.octa.acbc.dev/",
    })

    expect(html).toContain("#131315")
    expect(html).toMatch(/<svg\b[^>]*>[\s\S]*<\/svg>/)
    expect(html).toContain("Reintentar")
    expect(html).not.toMatch(/location\.reload\s*\(/)

    // Zero external stylesheets, scripts, images, or CSS imports/URLs
    expect(html).not.toMatch(/<link\b[^>]*href=["']https?:\/\//i)
    expect(html).not.toMatch(/<script\b[^>]*src=["']https?:\/\//i)
    expect(html).not.toMatch(/<img\b[^>]*src=["']https?:\/\//i)
    expect(html).not.toMatch(/@import\s+/i)
    expect(html).not.toMatch(/url\(\s*["']?https?:\/\//i)
  })

  it("escapes special characters so a URL cannot break out of the inline script string", async () => {
    const outDir = await makeTempDir()
    const rawUrl = 'https://preview.octa.acbc.dev/?q="</script><script>alert(1)</script>\\x'
    const { html } = await prepareAndroidOffline({
      outDir,
      serverUrl: rawUrl,
    })

    expect(html).not.toContain("</script><script>")
    const match = html.match(/const configuredUrl = (".*")/)
    expect(match).not.toBeNull()
    const parsedLiteral = JSON.parse(match![1]) as string
    expect(parsedLiteral).toBe(new URL(rawUrl).href)
  })
})
