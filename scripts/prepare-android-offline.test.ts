import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import capacitorConfig from "../capacitor.config"
import { prepareAndroidOffline } from "./prepare-android-offline.mjs"

const tempDirs: string[] = []
const originalLocation = window.location
const originalFetch = globalThis.fetch
const originalOnLine = Object.getOwnPropertyDescriptor(Navigator.prototype, "onLine")

async function makeTempDir() {
  const dir = await mkdtemp(path.join(tmpdir(), "octa-offline-"))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  globalThis.fetch = originalFetch
  Object.defineProperty(window, "location", {
    value: originalLocation,
    configurable: true,
    writable: true,
  })
  if (originalOnLine) {
    Object.defineProperty(Navigator.prototype, "onLine", originalOnLine)
  }
  sessionStorage.clear()
  document.body.innerHTML = ""
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

function mountOfflineHtml(
  html: string,
  options: {
    fetchImpl: typeof fetch
    onLine?: boolean
    replaceSpy?: ReturnType<typeof vi.fn>
  },
) {
  const bodyMatch = html.match(/<body>([\s\S]*?)<script>([\s\S]*?)<\/script>[\s\S]*<\/body>/)
  if (!bodyMatch) throw new Error("Could not extract body and inline script from offline.html")
  const [, markup, script] = bodyMatch

  document.body.innerHTML = markup

  const replaceSpy = options.replaceSpy ?? vi.fn()
  Object.defineProperty(window, "location", {
    value: { ...originalLocation, replace: replaceSpy },
    configurable: true,
    writable: true,
  })
  Object.defineProperty(Navigator.prototype, "onLine", {
    configurable: true,
    get: () => options.onLine ?? true,
  })
  globalThis.fetch = options.fetchImpl

  // Execute the inline script in the jsdom window context
  new Function(script)()

  const retryBtn = document.getElementById("retry") as HTMLButtonElement
  const retryLabel = document.getElementById("retry-label") as HTMLSpanElement
  const statusEl = document.getElementById("status") as HTMLParagraphElement
  const statusText = document.getElementById("status-text") as HTMLSpanElement

  return { retryBtn, retryLabel, statusEl, statusText, replaceSpy }
}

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

describe("offline.html retry feedback", () => {
  async function buildOfflineHtml(serverUrl = "https://octa.acbc.dev/") {
    const outDir = await makeTempDir()
    const { html } = await prepareAndroidOffline({ outDir, serverUrl })
    return html
  }

  it("shows loading state immediately, ignores double-taps, and reports still-offline after minimum beat", async () => {
    vi.useFakeTimers()
    const html = await buildOfflineHtml()
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"))

    const { retryBtn, retryLabel, statusEl, statusText, replaceSpy } = mountOfflineHtml(html, {
      fetchImpl: fetchMock,
      onLine: false,
    })

    retryBtn.click()
    retryBtn.click()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(retryBtn.disabled).toBe(true)
    expect(retryBtn.getAttribute("aria-busy")).toBe("true")
    expect(retryLabel.textContent).toBe("Reintentando...")
    expect(statusEl.classList.contains("is-visible")).toBe(false)

    // Still showing loading feedback before the 350ms minimum beat elapses
    await vi.advanceTimersByTimeAsync(200)
    expect(retryBtn.disabled).toBe(true)

    await vi.advanceTimersByTimeAsync(200)
    expect(retryBtn.disabled).toBe(false)
    expect(retryBtn.hasAttribute("aria-busy")).toBe(false)
    expect(retryLabel.textContent).toBe("Reintentar")
    expect(statusEl.classList.contains("is-visible")).toBe(true)
    expect(statusText.textContent).toBe("Seguís sin conexión.")
    expect(replaceSpy).not.toHaveBeenCalled()
  })

  it("reports connection error when navigator.onLine is true but host is unreachable", async () => {
    vi.useFakeTimers()
    const html = await buildOfflineHtml()
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("NetworkError"))

    const { retryBtn, statusEl, statusText } = mountOfflineHtml(html, {
      fetchImpl: fetchMock,
      onLine: true,
    })

    retryBtn.click()
    await vi.advanceTimersByTimeAsync(400)

    expect(retryBtn.disabled).toBe(false)
    expect(statusEl.classList.contains("is-visible")).toBe(true)
    expect(statusText.textContent).toBe("Todavía no pudimos conectar.")
  })

  it("aborts and reports timeout when the connectivity probe hangs", async () => {
    vi.useFakeTimers()
    const html = await buildOfflineHtml()
    const fetchMock = vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("Aborted")
            err.name = "AbortError"
            reject(err)
          })
        }),
    )

    const { retryBtn, statusEl, statusText } = mountOfflineHtml(html, {
      fetchImpl: fetchMock,
      onLine: true,
    })

    retryBtn.click()
    expect(retryBtn.disabled).toBe(true)

    await vi.advanceTimersByTimeAsync(8100)

    expect(retryBtn.disabled).toBe(false)
    expect(statusEl.classList.contains("is-visible")).toBe(true)
    expect(statusText.textContent).toBe("La conexión tardó demasiado.")
  })

  it("navigates to targetUrl and stays busy when the probe succeeds", async () => {
    const html = await buildOfflineHtml("https://staging.octa.acbc.dev/")
    const fetchMock = vi.fn().mockResolvedValue(new Response())

    const { retryBtn, retryLabel, replaceSpy } = mountOfflineHtml(html, {
      fetchImpl: fetchMock,
      onLine: true,
    })

    retryBtn.click()
    await vi.waitFor(() => {
      expect(replaceSpy).toHaveBeenCalledWith("https://staging.octa.acbc.dev/")
    })

    expect(fetchMock).toHaveBeenCalledWith(
      "https://staging.octa.acbc.dev/",
      expect.objectContaining({
        method: "HEAD",
        mode: "no-cors",
        cache: "no-store",
      }),
    )
    expect(retryBtn.disabled).toBe(true)
    expect(retryLabel.textContent).toBe("Reintentando...")
    expect(sessionStorage.getItem("octa_offline_retry_ts")).not.toBeNull()
  })

  it("shows failure feedback on load after a recent bounce-back (e.g. HTTP 5xx) and ignores stale timestamps", async () => {
    const html = await buildOfflineHtml()
    const fetchMock = vi.fn()

    sessionStorage.setItem("octa_offline_retry_ts", String(Date.now() - 2000))
    const recent = mountOfflineHtml(html, { fetchImpl: fetchMock })
    expect(recent.statusEl.classList.contains("is-visible")).toBe(true)
    expect(recent.statusText.textContent).toBe("Todavía no pudimos conectar.")
    expect(sessionStorage.getItem("octa_offline_retry_ts")).toBeNull()

    sessionStorage.setItem("octa_offline_retry_ts", String(Date.now() - 60_000))
    const stale = mountOfflineHtml(html, { fetchImpl: fetchMock })
    expect(stale.statusEl.classList.contains("is-visible")).toBe(false)
    expect(stale.statusText.textContent).toBe("")
  })
})
