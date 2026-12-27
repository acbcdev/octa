import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CircleAlert, HardDrive, LoaderCircle } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/core/ui/button"
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
} from "@/core/ui/code-block"
import { useKey } from "@/core/hooks/use-key"
import { store } from "@/core/store"
import type { OAuthGrant } from "@/core/store/types"
import { formatOrigin } from "@/auth/format-origin"
import { ScopePills } from "@/auth/oauth-shared"
import { Block, Group, Page } from "@/settings/ui"

const OAUTH_GRANTS_KEY = ["oauth-grants"]

const GRANTED_AT = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "short",
  year: "numeric",
})

function formatDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : GRANTED_AT.format(d)
}

function errorMessage(e: unknown): string {
  // Supabase puede devolver objetos planos con `.message` que no son instancia de Error.
  return e instanceof Error || (e && typeof e === "object" && "message" in e)
    ? String((e as { message: unknown }).message)
    : String(e)
}

function GrantsList({ grants }: { grants: OAuthGrant[] }) {
  const qc = useQueryClient()
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const revoke = useMutation({
    mutationFn: ({ clientId }: { clientId: string; clientName: string }) =>
      store.oauth.revokeGrant(clientId),
    onSuccess: async (_data, { clientName }) => {
      setConfirmId(null)
      toast.success(`Acceso revocado para ${clientName}`)
      await qc.invalidateQueries({ queryKey: OAUTH_GRANTS_KEY })
    },
    onError: (e) => {
      toast.error(errorMessage(e))
    },
  })

  // Esc cancela la confirmación inline sin cerrar el dialog de Ajustes.
  useKey(
    (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return
      e.stopPropagation()
      setConfirmId(null)
    },
    { capture: true, enabled: confirmId !== null && !revoke.isPending },
  )

  if (grants.length === 0) {
    return (
      <Group>
        <Block>
          <p className="text-sm text-muted-foreground">No hay clientes conectados.</p>
        </Block>
      </Group>
    )
  }

  return (
    <Group title="Clientes autorizados">
      {grants.map((grant) => {
        const origin = formatOrigin(grant.client.uri)
        const confirming = confirmId === grant.client.id
        const revoking = revoke.isPending && revoke.variables?.clientId === grant.client.id
        return (
          <div
            key={grant.client.id}
            className="flex items-start justify-between gap-4 py-3.5 max-sm:flex-col max-sm:items-stretch"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <p className="text-sm font-medium">{grant.client.name}</p>
                {origin && <span className="mono-dim break-all">{origin}</span>}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Autorizado el <span className="mono-dim">{formatDate(grant.grantedAt)}</span>
              </p>
              <ScopePills scopes={grant.scopes} label="Scopes otorgados" className="mt-2" />
            </div>
            {confirming ? (
              <span className="flex shrink-0 gap-2">
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={revoke.isPending}
                  onClick={() =>
                    revoke.mutate({ clientId: grant.client.id, clientName: grant.client.name })
                  }
                >
                  {revoking && <LoaderCircle className="animate-spin" />}
                  Sí, revocar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={revoke.isPending}
                  onClick={() => setConfirmId(null)}
                >
                  Cancelar
                </Button>
              </span>
            ) : (
              <Button
                size="sm"
                variant="outline"
                disabled={revoke.isPending}
                className="shrink-0"
                onClick={() => setConfirmId(grant.client.id)}
              >
                Revocar
              </Button>
            )}
          </div>
        )
      })}
    </Group>
  )
}

export function McpConnectionsPage() {
  const isLocal = store.mode === "local"
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: OAUTH_GRANTS_KEY,
    queryFn: () => store.oauth.listGrants(),
    enabled: !isLocal,
  })

  const installCommand = `claude mcp add --transport http octa ${import.meta.env.VITE_SUPABASE_URL}/functions/v1/mcp`

  return (
    <Page
      title="Conexiones MCP"
      desc="Clientes externos autorizados para acceder a tu cuenta mediante OAuth 2.1."
    >
      {!isLocal && (
        <Group title="Claude Code">
          <Block>
            <CodeBlock size="sm">
              <CodeBlockContent wrap className="pe-12 break-all">
                {installCommand}
              </CodeBlockContent>
              <CodeBlockActions>
                <CodeBlockCopyButton value={installCommand} />
              </CodeBlockActions>
            </CodeBlock>
          </Block>
        </Group>
      )}
      {isLocal ? (
        <Group>
          <Block>
            <div className="flex items-start gap-3">
              <HardDrive className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
              <div className="text-sm">
                <p className="font-medium">No disponible en modo local</p>
                <p className="mt-1 text-muted-foreground">
                  Las conexiones MCP OAuth solo aplican con una cuenta Supabase. Iniciá sesión con
                  Supabase para ver y revocar clientes autorizados.
                </p>
              </div>
            </div>
          </Block>
        </Group>
      ) : isPending ? (
        <Group>
          <Block>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />
              Cargando conexiones…
            </div>
          </Block>
        </Group>
      ) : isError ? (
        <Group>
          <Block>
            <div
              role="alert"
              className="flex items-start justify-between gap-4 max-sm:flex-col max-sm:items-stretch"
            >
              <div className="flex items-start gap-3">
                <CircleAlert className="mt-0.5 size-5 shrink-0 text-destructive" />
                <div className="text-sm">
                  <p className="font-medium">No pudimos cargar las conexiones</p>
                  <p className="mt-1 text-muted-foreground">
                    Revisá tu conexión e intentá de nuevo.
                  </p>
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={() => void refetch()}>
                Reintentar
              </Button>
            </div>
          </Block>
        </Group>
      ) : (
        <GrantsList grants={data} />
      )}
    </Page>
  )
}
