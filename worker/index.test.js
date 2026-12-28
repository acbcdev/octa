import worker from "./index.js"

const MCP = "https://ref.supabase.co/functions/v1/mcp"
const upstream = vi.fn(async () => new Response("mcp"))
const env = {
  SUPABASE_URL: "https://ref.supabase.co",
  ASSETS: { fetch: vi.fn(async () => new Response("spa")) },
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal("fetch", upstream)
})
afterEach(() => vi.unstubAllGlobals())

it("proxies /mcp forwarding the original request", async () => {
  const req = new Request("https://octa.acbc.dev/mcp", { method: "POST", body: "{}" })
  await worker.fetch(req, env)
  expect(upstream).toHaveBeenCalledWith(MCP, req)
})
