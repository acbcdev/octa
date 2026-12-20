import { Hand, Zap } from "lucide-react"
import { Button } from "@/core/ui/button"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/core/ui/select"
import { cn } from "@/core/lib/utils"
import {
  APPROVAL_LEVELS,
  decodeModelKey,
  encodeModelKey,
  saveAgentSettings,
  saveApprovalLevel,
  setActiveModel,
  setSkillModel,
  useAgentSettings,
  useApprovalLevel,
  visibleModels,
  type ActiveModel,
  type AgentSettings,
  type ApprovalLevel,
} from "@/core/agent/provider"
import { ProviderSettings } from "@/agent/provider-settings"
import { SkillsSettings } from "@/agent/skills-settings"
import { Block, Group, Page, Row } from "@/settings/ui"
import type { SettingsPage } from "@/settings/settings"

export function ProvidersPage() {
  const { settings } = useAgentSettings()
  const models = visibleModels(settings).length
  return (
    <Page
      title="Proveedores"
      desc={`${settings.providers.length} configurados · ${models} modelos visibles. Las keys viven solo en este navegador y salen directo hacia cada Proveedor.`}
    >
      <ProviderSettings />
    </Page>
  )
}

const LEVEL_ICONS: Record<ApprovalLevel, typeof Hand> = {
  ask: Hand,
  skip: Zap,
}

const CHAT = "chat"

// Select de modelos visibles; `sameAsChat` agrega la opción que borra el override.
function ModelSelect({
  label,
  value,
  settings,
  sameAsChat,
  onChange,
}: {
  label: string
  value: string
  settings: AgentSettings
  sameAsChat?: boolean
  onChange: (m: ActiveModel | null) => void
}) {
  return (
    <Select
      value={value}
      onValueChange={(v) => {
        if (v === CHAT) return onChange(null)
        const parsed = decodeModelKey(v)
        if (parsed) onChange(parsed)
      }}
    >
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {sameAsChat && <SelectItem value={CHAT}>Mismo que el chat</SelectItem>}
        {settings.providers.map((p) => (
          <SelectGroup key={p.id}>
            <SelectLabel>{p.name}</SelectLabel>
            {p.models
              .filter((m) => m.visible)
              .map((m) => (
                <SelectItem key={m.id} value={encodeModelKey({ providerId: p.id, modelId: m.id })}>
                  {m.id}
                </SelectItem>
              ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  )
}

export function ModelPage({ go }: { go: (page: SettingsPage) => void }) {
  const { settings, active } = useAgentSettings()
  const all = visibleModels(settings)
  const level = useApprovalLevel()
  const value = active
    ? encodeModelKey({ providerId: active.provider.id, modelId: active.modelId })
    : ""
  const sm = settings.skillModel
  const skillValue = sm ? encodeModelKey(sm) : CHAT
  return (
    <Page
      title="Modelo y aprobaciones"
      desc="Con qué modelo habla el Agente y cuánto te pregunta antes de tocar tus notas."
    >
      <Group title="Modelo por defecto">
        {all.length === 0 ? (
          <Row label="Sin modelos" desc="Agregá un Proveedor para elegir modelo.">
            <Button size="sm" variant="outline" onClick={() => go("providers")}>
              Ir a Proveedores
            </Button>
          </Row>
        ) : (
          <Row label="Modelo activo" desc="El del chat nuevo. Se cambia también desde el composer.">
            <ModelSelect
              label="Modelo activo"
              value={value}
              settings={settings}
              onChange={(a) => saveAgentSettings(setActiveModel(settings, a))}
            />
          </Row>
        )}
        {all.length > 0 && (
          <Row
            label="Modelo de Habilidades"
            desc="Para Mejora la redacción, Revisa, Explica y Modificar formato. Un modelo rápido alcanza."
          >
            <ModelSelect
              label="Modelo de Habilidades"
              value={skillValue}
              settings={settings}
              sameAsChat
              onChange={(skillModel) => saveAgentSettings(setSkillModel(settings, skillModel))}
            />
          </Row>
        )}
      </Group>
      <Group
        title="Nivel de aprobación"
        desc="Los niveles menos estrictos aceptan riesgo de prompt injection: una nota maliciosa podría hacer que el Agente cambie cosas sin preguntarte."
      >
        {APPROVAL_LEVELS.map((l) => {
          const Icon = LEVEL_ICONS[l.id]
          const on = level === l.id
          return (
            <Block key={l.id} className="py-0">
              <button
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => saveApprovalLevel(l.id)}
                className="flex w-full items-start gap-3 py-3.5 text-left"
              >
                <Icon className={cn("mt-0.5 shrink-0", l.id === "skip" && "text-warning")} />
                <span className="flex flex-1 flex-col">
                  <span className={cn("text-sm font-medium", l.id === "skip" && "text-warning")}>
                    {l.name}
                  </span>
                  <span className="text-sm text-muted-foreground">{l.desc}</span>
                </span>
                <span
                  aria-hidden
                  className={cn(
                    "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
                    on ? "border-foreground" : "border-border-strong/40",
                  )}
                >
                  {on && <span className="size-2 rounded-full bg-foreground" />}
                </span>
              </button>
            </Block>
          )
        })}
      </Group>
    </Page>
  )
}

export function SkillsPage() {
  return (
    <Page
      title="Skills"
      desc="Instrucciones que invocás con /nombre en el chat. Editar una de fábrica guarda un override."
    >
      <SkillsSettings />
    </Page>
  )
}
