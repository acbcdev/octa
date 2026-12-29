import { useEffect, useState, type ReactNode } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { Check, ChevronRight, CircleAlert, HardDrive, LoaderCircle, X } from "lucide-react"
import { Button } from "@/core/ui/button"
import { Logo } from "@/shell/sidebar"
import { store } from "@/core/store"
import type { OAuthAuthorizationRequest } from "@/core/store/types"
import { formatOrigin } from "@/auth/format-origin"
import { ScopePills } from "@/auth/oauth-shared"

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

const IDENTITY_SCOPES = [
  ["email", "email"],
  ["profile", "perfil"],
  ["phone", "teléfono"],
] as const

const LIST_FORMAT = new Intl.ListFormat("es", { type: "conjunction" })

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
    <div className="fade-in flex min-h-dvh flex-col items-center justify-center bg-background px-6 pt-safe-6 pb-safe-6 sm:px-10 sm:pt-safe-10 sm:pb-safe-10">
      <div className="w-full max-w-md rounded-xl bg-hero p-6 shadow-hero sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <Logo className="size-8" />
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
  const identity = IDENTITY_SCOPES.filter(([scope]) => request.scopes.includes(scope)).map(
    ([, label]) => label,
  )

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-semibold tracking-tight text-balance wrap-anywhere">
        <span>{request.client.name}</span> quiere acceder a tu cuenta
      </h1>

      <dl className="flex flex-col gap-3 rounded-lg bg-background p-4 text-sm">
        <div className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground">Cuenta</dt>
          <dd className="font-medium wrap-anywhere">{request.userEmail}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground">Te redirige a</dt>
          <dd className="font-medium wrap-anywhere">{formatOrigin(request.redirectUri)}</dd>
        </div>
      </dl>

      <ul className="flex flex-col gap-2.5 text-sm" aria-label="Permisos">
        <Permission allowed>
          Podrá leer, crear, modificar y borrar tus notas, notebooks y hábitos
        </Permission>
        <Permission allowed>
          Podrá leer, crear, modificar y borrar tus inversiones, incluidas las razones de compra
        </Permission>
        {identity.length > 0 && (
          <Permission allowed>Podrá ver tu {LIST_FORMAT.format(identity)}</Permission>
        )}
        {request.scopes.includes("offline_access") && (
          <Permission allowed>Seguirá conectado hasta que lo revoques en Ajustes</Permission>
        )}
        <Permission>No podrá ver tus skills</Permission>
      </ul>

      <details className="group text-sm">
        <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-4 group-open:rotate-90" />
          Detalles técnicos
        </summary>
        <div className="mt-3 flex flex-col gap-3">
          <p className="font-mono text-xs break-all text-muted-foreground">{request.redirectUri}</p>
          <ScopePills scopes={request.scopes} label="Scopes solicitados" />
        </div>
      </details>

      {actionError && (
        <div role="alert" className="flex gap-3 rounded-xl border border-border bg-card px-4 py-3">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
          <p className="text-sm text-destructive">
            No pudimos completar la acción. Intentá de nuevo.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          Autorizá solo si vos iniciaste esta conexión y reconocés el destino.
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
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
          <Button size="lg" disabled={pending !== null} onClick={onApprove} className="sm:flex-1">
            {pending === "approve" && <LoaderCircle className="animate-spin" />}
            Autorizar
          </Button>
        </div>
      </div>
    </div>
  )
}

function Permission({ allowed = false, children }: { allowed?: boolean; children: ReactNode }) {
  const Icon = allowed ? Check : X
  return (
    <li className="flex gap-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className={allowed ? undefined : "text-muted-foreground"}>{children}</span>
    </li>
  )
}
