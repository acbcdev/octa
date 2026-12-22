import { useEffect, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { CircleAlert, HardDrive, LoaderCircle, ShieldCheck } from "lucide-react"
import { Button } from "@/core/ui/button"
import { store } from "@/core/store"
import type { OAuthAuthorizationRequest } from "@/core/store/types"
import { formatOrigin, ScopePills } from "@/oauth/shared"

type State =
  | { kind: "local" }
  | { kind: "missing" }
  | { kind: "loading" }
  | { kind: "redirecting" }
  | { kind: "ready"; request: OAuthAuthorizationRequest }
  | { kind: "error" }

type Action = "approve" | "deny" | null

const ERROR_ALERTS: Record<"missing" | "error", { title: string; description: string }> = {
  missing: {
    title: "Falta el identificador de autorización",
    description: "Este enlace está incompleto. Volvé a iniciar la conexión desde tu cliente MCP.",
  },
  error: {
    title: "No pudimos cargar la solicitud",
    description:
      "El enlace puede haber expirado o ser inválido. Volvé a iniciar la conexión desde tu cliente MCP.",
  },
}

function defaultRedirect(url: string) {
  window.location.assign(url)
}

export function OAuthConsent({ redirect = defaultRedirect }: { redirect?: (url: string) => void }) {
  const [params] = useSearchParams()
  const authorizationId = params.get("authorization_id")?.trim() ?? ""
  const [state, setState] = useState<State>(() => {
    if (store.mode === "local") return { kind: "local" }
    if (!authorizationId) return { kind: "missing" }
    return { kind: "loading" }
  })
  const [pending, setPending] = useState<Action>(null)
  const [actionError, setActionError] = useState(false)

  useEffect(() => {
    if (store.mode === "local") {
      setState({ kind: "local" })
      return
    }
    if (!authorizationId) {
      setState({ kind: "missing" })
      return
    }

    let cancelled = false
    setState({ kind: "loading" })
    setActionError(false)

    store.oauth
      .getAuthorizationDetails(authorizationId)
      .then((res) => {
        if (cancelled) return
        if ("redirectUrl" in res) {
          setState({ kind: "redirecting" })
          redirect(res.redirectUrl)
          return
        }
        setState({ kind: "ready", request: res })
      })
      .catch(() => {
        if (!cancelled) setState({ kind: "error" })
      })

    return () => {
      cancelled = true
    }
  }, [authorizationId, redirect])

  async function respond(action: "approve" | "deny") {
    if (pending) return
    setActionError(false)
    setPending(action)
    try {
      const res =
        action === "approve"
          ? await store.oauth.approveAuthorization(authorizationId)
          : await store.oauth.denyAuthorization(authorizationId)
      setState({ kind: "redirecting" })
      redirect(res.redirectUrl)
    } catch {
      setActionError(true)
      setPending(null)
    }
  }

  return (
    <div className="fade-in flex min-h-dvh flex-col items-center justify-center bg-background p-6 sm:p-10">
      <div className="w-full max-w-md rounded-xl bg-hero p-6 shadow-hero sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="size-8" />
          <span className="text-base font-semibold tracking-tight">Octa</span>
        </div>

        {state.kind === "loading" && (
          <div className="flex items-center gap-3 py-6 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" />
            Cargando solicitud…
          </div>
        )}

        {state.kind === "redirecting" && (
          <div className="flex items-center gap-3 py-6 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" />
            Redirigiendo al cliente…
          </div>
        )}

        {state.kind === "local" && (
          <div className="flex flex-col gap-5">
            <div className="flex gap-3">
              <HardDrive className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
              <div>
                <h1 className="text-lg font-semibold tracking-tight">
                  No disponible en modo local
                </h1>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  OAuth solo funciona con una cuenta Supabase. Iniciá sesión con Supabase para
                  autorizar clientes MCP externos.
                </p>
              </div>
            </div>
            <Button asChild variant="outline" size="lg" className="w-full">
              <Link to="/">Volver a Octa</Link>
            </Button>
          </div>
        )}

        {(state.kind === "missing" || state.kind === "error") && (
          <ConsentAlert {...ERROR_ALERTS[state.kind]} />
        )}

        {state.kind === "ready" && (
          <ConsentBody
            request={state.request}
            pending={pending}
            actionError={actionError}
            onApprove={() => void respond("approve")}
            onDeny={() => void respond("deny")}
          />
        )}
      </div>
    </div>
  )
}

function ConsentAlert({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex flex-col gap-5">
      <div role="alert" className="flex gap-3 rounded-xl border border-border bg-card px-4 py-3.5">
        <CircleAlert className="mt-0.5 size-5 shrink-0 text-destructive" />
        <div className="text-sm">
          <p className="font-medium text-destructive">{title}</p>
          <p className="mt-1 text-muted-foreground">{description}</p>
        </div>
      </div>
      <Button asChild variant="outline" size="lg" className="w-full">
        <Link to="/">Volver a Octa</Link>
      </Button>
    </div>
  )
}

function ConsentBody({
  request,
  pending,
  actionError,
  onApprove,
  onDeny,
}: {
  request: OAuthAuthorizationRequest
  pending: Action
  actionError: boolean
  onApprove: () => void
  onDeny: () => void
}) {
  const origin = formatOrigin(request.redirectUri)

  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="mb-2 flex items-center gap-2 text-signal">
          <ShieldCheck className="size-4" />
          <span className="eyebrow text-muted-foreground">Solicitud OAuth</span>
        </div>
        <h1 className="text-xl font-semibold tracking-tight">Autorizar acceso</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{request.client.name}</span> quiere
          conectarse a tu cuenta{" "}
          <span className="font-mono text-xs break-all text-fg-secondary">{request.userEmail}</span>
          .
        </p>
      </div>

      <div className="rounded-xl bg-muted/60 p-4">
        <p className="eyebrow text-muted-foreground">Redirige a</p>
        {origin && origin !== request.redirectUri ? (
          <>
            <p className="mt-1 font-mono text-sm font-medium break-all text-foreground">{origin}</p>
            <p className="mt-0.5 font-mono text-xs break-all text-muted-foreground">
              {request.redirectUri}
            </p>
          </>
        ) : (
          <p className="mt-1 font-mono text-xs break-all text-foreground">{request.redirectUri}</p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <p className="eyebrow text-muted-foreground">Alcance</p>
        <ScopePills scopes={request.scopes} label="Scopes solicitados" />
        <p className="text-sm text-muted-foreground">
          Podrá leer, crear y modificar tus notas, notebooks y hábitos. No podrá borrarlos ni ver
          tus skills.
        </p>
        <p className="text-sm font-medium">
          Autorizá solo si vos iniciaste esta conexión y reconocés el destino.
        </p>
      </div>

      {actionError && (
        <div role="alert" className="flex gap-3 rounded-xl border border-border bg-card px-4 py-3">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
          <p className="text-sm text-destructive">
            No pudimos completar la acción. Intentá de nuevo.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-2 pt-1 sm:flex-row-reverse">
        <Button size="lg" disabled={pending !== null} onClick={onApprove} className="sm:flex-1">
          {pending === "approve" && <LoaderCircle className="animate-spin" />}
          Autorizar
        </Button>
        <Button
          variant="outline"
          size="lg"
          disabled={pending !== null}
          onClick={onDeny}
          className="sm:flex-1"
        >
          {pending === "deny" && <LoaderCircle className="animate-spin" />}
          Rechazar
        </Button>
      </div>
    </div>
  )
}
