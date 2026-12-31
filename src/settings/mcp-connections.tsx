import { useState, type ComponentType, type SVGProps } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CircleAlert, HardDrive, Link, LoaderCircle, Plug } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/core/ui/button"
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
} from "@/core/ui/code-block"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/core/ui/empty"
import { Antigravity } from "@/core/ui/svgs/antigravity"
import { ClaudeCode } from "@/core/ui/svgs/claudeCode"
import { CodexDark } from "@/core/ui/svgs/codexDark"
import { CodexLight } from "@/core/ui/svgs/codexLight"
import { Gemini } from "@/core/ui/svgs/gemini"
import { GrokDark } from "@/core/ui/svgs/grokDark"
import { GrokLight } from "@/core/ui/svgs/grokLight"
import { Opencode } from "@/core/ui/svgs/opencode"
import { OpencodeDark } from "@/core/ui/svgs/opencodeDark"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import { useKey } from "@/core/hooks/use-key"
import { store } from "@/core/store"
import type { OAuthGrant } from "@/core/store/types"
import { cn } from "@/core/lib/utils"
import { formatOrigin } from "@/auth/format-origin"
import { ScopePills } from "@/auth/oauth-shared"
import { Block, Group, Page } from "@/settings/ui"

const OAUTH_GRANTS_KEY = ["oauth-grants"]

const SERVER_URL = "https://octa.acbc.dev/mcp"

type Svg = ComponentType<SVGProps<SVGSVGElement>>

// `icon` es [light, dark]; los logos a color traen uno solo.
const SETUPS: { name: string; icon: [Svg, Svg?]; code: string }[] = [
  {
    name: "Claude Code",
    icon: [ClaudeCode],
    code: `claude mcp add --transport http octa ${SERVER_URL}\nclaude mcp login octa`,
  },
  {
    name: "Codex",
    icon: [CodexLight, CodexDark],
    code: `codex mcp add octa --url ${SERVER_URL}\ncodex mcp login octa`,
  },
  { name: "Antigravity", icon: [Antigravity], code: `agy mcp add octa ${SERVER_URL}` },
  { name: "Grok", icon: [GrokLight, GrokDark], code: `grok mcp add -s user octa ${SERVER_URL}` },
  {
    name: "opencode",
    icon: [Opencode, OpencodeDark],
    code: `opencode mcp add octa --url ${SERVER_URL} --global\nopencode mcp auth octa`,
  },
  {
    name: "Gemini",
    icon: [Gemini],
    code: `gemini mcp add -s user --transport http octa ${SERVER_URL}`,
  },
  { name: "Otro", icon: [Link], code: SERVER_URL },
]

function ClientLogo({ icon: [Light, Dark], className }: { icon: [Svg, Svg?]; className?: string }) {
  if (!Dark) return <Light className={className} aria-hidden />
  return (
    <>
      <Light className={cn(className, "dark:hidden")} aria-hidden />
      <Dark className={cn(className, "hidden dark:block")} aria-hidden />
    </>
  )
}

// El nombre lo declara cada cliente al registrarse: el logo es decorativo, no prueba identidad.
function grantIcon(clientName: string): [Svg, Svg?] {
  const name = clientName.toLowerCase()
  return (
    SETUPS.find((s) => s.name !== "Otro" && name.includes(s.name.split(" ")[0].toLowerCase()))
      ?.icon ?? [Plug]
  )
}

function ServerSetup() {
  const [name, setName] = useState(SETUPS[0].name)
  const { code } = SETUPS.find((s) => s.name === name) ?? SETUPS[0]

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <ToggleGroup
        type="single"
        value={name}
        onValueChange={(v) => v && setName(v)}
        className="max-w-full overflow-x-auto"
        aria-label="Cliente"
      >
        {SETUPS.map(({ name: label, icon }) => (
          <ToggleGroupItem key={label} value={label}>
            <ClientLogo icon={icon} />
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <CodeBlock size="sm">
        <CodeBlockContent wrap className="pe-12 break-all">
          {code}
        </CodeBlockContent>
        <CodeBlockActions>
          <CodeBlockCopyButton key={name} value={code} />
        </CodeBlockActions>
      </CodeBlock>
    </div>
  )
}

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
      <Empty className="hatch flex-none rounded-xl py-10 ring-1 ring-foreground/10">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Plug />
          </EmptyMedia>
          <EmptyTitle>Sin conexiones.</EmptyTitle>
          <EmptyDescription>Conectá un cliente desde arriba.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <Group title="Clientes autorizados">
      {grants.map((grant) => {
        const origin = formatOrigin(grant.client.uri)
        const confirming = confirmId === grant.client.id
        const revoking = revoke.isPending && revoke.variables?.clientId === grant.client.id
        return (
          <div key={grant.client.id} className="flex items-start gap-3 py-3.5 max-sm:flex-wrap">
            <ClientLogo icon={grantIcon(grant.client.name)} className="size-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <p className="text-sm font-medium">{grant.client.name}</p>
                {origin && <span className="mono-dim break-all">{origin}</span>}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <p>
                  Autorizado el <span className="mono-dim">{formatDate(grant.grantedAt)}</span>
                </p>
                <ScopePills scopes={grant.scopes} label="Scopes otorgados" />
              </div>
            </div>
            {confirming ? (
              <span className="ml-auto flex shrink-0 gap-2">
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
                className="ml-auto shrink-0"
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

  return (
    <Page title="Conexiones MCP">
      {!isLocal && <ServerSetup />}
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
