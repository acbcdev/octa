import { useIsMobile } from "@/core/hooks/use-mobile"
import { useSidebarCollapsed } from "@/core/hooks/use-sidebar-collapsed"
import { useSidebarPrefs, type Entry, type SidebarPrefs } from "@/core/hooks/use-sidebar-prefs"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import { cn } from "@/core/lib/utils"
import { ArrangeList } from "@/settings/arrange-list"
import { Group, Page, Row } from "@/settings/ui"
import { GROUP, inDrawer, ITEM } from "@/shell/sidebar-entries"

const STYLES: [SidebarPrefs["style"], string][] = [
  ["sidebar", "Clásico"],
  ["floating", "Flotante"],
  ["inset", "Integrado"],
]

// Miniatura de la pantalla con cada estilo, con las mismas superficies que el sidebar real.
function StyleThumb({ style }: { style: SidebarPrefs["style"] }) {
  const floating = style === "floating"
  const inset = style === "inset"
  return (
    <span
      className={cn(
        "flex h-20 w-full overflow-hidden rounded-md ring-1 ring-foreground/10",
        inset ? "bg-sidebar" : "bg-background",
      )}
    >
      <span
        className={cn(
          "flex w-1/3 flex-col gap-1.5 bg-sidebar p-2",
          floating && "m-1.5 rounded-sm shadow-sm ring-1 ring-sidebar-border",
          style === "sidebar" && "border-r border-sidebar-border",
        )}
      >
        {["w-full", "w-3/4", "w-5/6"].map((w) => (
          <span key={w} className={cn("h-1 rounded-xs bg-muted-foreground/50", w)} />
        ))}
      </span>
      {inset && <span className="my-1.5 mr-1.5 flex-1 rounded-sm bg-background shadow-sm" />}
    </span>
  )
}

function Choice<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: V
  options: [V, string][]
  onChange: (value: V) => void
}) {
  return (
    <Row label={label}>
      <ToggleGroup
        type="single"
        value={value}
        // Radix manda "" al tocar la opción ya elegida: no cambia nada.
        onValueChange={(next) => {
          const picked = options.find(([id]) => id === next)
          if (picked) onChange(picked[0])
        }}
        aria-label={label}
      >
        {options.map(([id, name]) => (
          <ToggleGroupItem key={id} value={id}>
            {name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Row>
  )
}

// En mobile se edita sólo lo que muestra el drawer; lo demás queda en el lugar que tenía.
function mergeVisible<E extends Entry>(all: E[], edited: E[]): E[] {
  const ids = new Set(edited.map((e) => e.id))
  const queue = [...edited]
  return all.map((e) => (ids.has(e.id) ? queue.shift()! : e))
}

export function SidebarPage() {
  const isMobile = useIsMobile()
  const [prefs, patch] = useSidebarPrefs()
  const [collapsed, setCollapsed] = useSidebarCollapsed()
  const { items, groups } = prefs

  return (
    <Page title="Sidebar">
      {/* En mobile el sidebar es un drawer: estilo, ancho y colapsado no aplican. */}
      {!isMobile && (
        <Group title="Estilo">
          <div className="grid grid-cols-3 gap-2 py-3.5">
            {STYLES.map(([id, name]) => (
              <button
                key={id}
                type="button"
                aria-pressed={prefs.style === id}
                onClick={() => patch({ style: id })}
                className={cn(
                  "flex cursor-pointer flex-col gap-2 rounded-lg p-2 text-left ring-1 ring-foreground/10 transition-shadow",
                  prefs.style === id && "ring-2 ring-foreground",
                )}
              >
                <StyleThumb style={id} />
                <span className="px-1 text-sm font-medium">{name}</span>
              </button>
            ))}
          </div>
          <Choice
            label="Ancho"
            value={prefs.width}
            options={[
              ["narrow", "Angosto"],
              ["normal", "Normal"],
              ["wide", "Ancho"],
            ]}
            onChange={(width) => patch({ width })}
          />
          <Choice
            label="Altura de las filas"
            value={prefs.rows}
            options={[
              ["compact", "Compacta"],
              ["normal", "Normal"],
              ["roomy", "Amplia"],
            ]}
            onChange={(rows) => patch({ rows })}
          />
          <Choice
            label="Estado"
            value={collapsed ? "closed" : "open"}
            options={[
              ["open", "Abierto"],
              ["closed", "Colapsado"],
            ]}
            onChange={(v) => setCollapsed(v === "closed")}
          />
          <Choice
            label="Al colapsarlo"
            value={prefs.closed}
            options={[
              ["hidden", "Ocultar"],
              ["icons", "Solo íconos"],
            ]}
            onChange={(closed) => patch({ closed })}
          />
        </Group>
      )}
      <Group title="Accesos">
        <ArrangeList
          label="Accesos"
          entries={isMobile ? items.filter(inDrawer) : items}
          meta={ITEM}
          onChange={(next) => patch({ items: mergeVisible(items, next) })}
        />
      </Group>
      <Group title="Listas">
        <ArrangeList
          label="Listas"
          entries={isMobile ? groups.filter(inDrawer) : groups}
          meta={GROUP}
          onChange={(next) => patch({ groups: mergeVisible(groups, next) })}
        />
      </Group>
    </Page>
  )
}
