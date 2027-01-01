import { TEST_TRM } from "@/testing/market"

// En modo de prueba nada sale a internet: la TRM es fija y el resto falla como si no hubiera red.
// `localhost` sí responde, para probar el Agente contra un modelo local.
export function blockNetwork(target: Pick<typeof globalThis, "fetch"> = globalThis) {
  const real = target.fetch
  const blocked = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href)
    if (url.origin === location.origin || ["localhost", "127.0.0.1"].includes(url.hostname))
      return real.call(globalThis, input, init)
    if (url.hostname === "www.datos.gov.co") return Response.json([{ valor: String(TEST_TRM) }])
    throw new TypeError(`Sin internet en modo de prueba: ${url.host}`)
  }
  target.fetch = Object.assign(blocked, real)
  // Los logos de las empresas son <img> de otro sitio: no pasan por fetch.
  const policy = document.createElement("meta")
  policy.httpEquiv = "Content-Security-Policy"
  policy.content = "img-src 'self' data: blob:"
  document.head.append(policy)
}
