const METADATA = "/.well-known/oauth-protected-resource"

export default {
  fetch(req, env) {
    const { pathname } = new URL(req.url)
    const mcp = `${env.SUPABASE_URL}/functions/v1/mcp`

    // Proxied, not redirected: clients drop Authorization on cross-origin redirects.
    if (pathname === "/mcp") return fetch(mcp, req)
    if (pathname === `/mcp${METADATA}` || pathname === `${METADATA}/mcp`) {
      return fetch(mcp + METADATA, req)
    }

    return env.ASSETS.fetch(req)
  },
}
