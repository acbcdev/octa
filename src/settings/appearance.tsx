import { Card } from "@/core/ui/card"
import type { Note, Notebook } from "@/core/types/database"
import { NoteCard } from "@/review/note-card"
import { useSidebarCollapsed } from "@/core/hooks/use-sidebar-collapsed"
import { useTheme } from "@/core/hooks/use-theme"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import { useCurrency } from "@/investments/currency"
import { RadiusPicker, ThemeSegment } from "@/settings/controls"
import { Block, Group, Page, Row } from "@/settings/ui"

const noop = () => {}
// SAFETY: NoteCard sólo lee id, title y content de la nota, y name e icon del notebook.
const DEMO_NOTE = {
  id: "preview",
  title: "Closures",
  content: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "Una closure es una función que recuerda el scope donde nació, aunque ese scope ya haya terminado de ejecutarse.",
          },
        ],
      },
    ],
  },
} as unknown as Note
const DEMO_NOTEBOOK = { name: "JavaScript", icon: null } as Notebook

// Vista previa: la card de Repaso real (como el landing), así no se desincroniza de la app.
function Preview() {
  return (
    // Sin las alturas reservadas de la cola: el selector de radio tiene que verse junto a la card.
    <div
      inert
      className="rounded-xl bg-background p-4 ring-1 ring-foreground/10 [&_h2]:min-h-0 [&_h2+p]:min-h-0"
    >
      <Card className="relative rounded-2xl bg-hero py-5 shadow-hero">
        <div className="w-full px-5">
          <NoteCard
            note={DEMO_NOTE}
            notebook={DEMO_NOTEBOOK}
            position=""
            headingAs="h2"
            onOpen={noop}
            onOpenExpanded={noop}
            onPrev={noop}
            onNext={noop}
            isFirst={false}
          />
        </div>
      </Card>
    </div>
  )
}

export function AppearancePage() {
  const [dark, toggleTheme] = useTheme()
  const [collapsed, setCollapsed] = useSidebarCollapsed()
  const [currency, , setCurrency] = useCurrency()
  return (
    <Page title="Apariencia">
      <Group title="Vista previa">
        <Block>
          <Preview />
        </Block>
      </Group>
      <Group title="Tema">
        <Row label="Modo">
          <ThemeSegment dark={dark} onToggle={toggleTheme} />
        </Row>
        <Row label="Radio de borde" stack>
          <RadiusPicker />
        </Row>
      </Group>
      <Group title="Interfaz">
        <Row label="Sidebar al abrir" desc="Estado inicial; ⌘B lo alterna igual.">
          <ToggleGroup
            type="single"
            value={collapsed ? "1" : "0"}
            onValueChange={(v) => v && setCollapsed(v === "1")}
            aria-label="Sidebar al abrir"
          >
            <ToggleGroupItem value="0">Abierto</ToggleGroupItem>
            <ToggleGroupItem value="1">Colapsado</ToggleGroupItem>
          </ToggleGroup>
        </Row>
      </Group>
      <Group title="Inversiones">
        <Row label="Moneda principal">
          <ToggleGroup
            type="single"
            value={currency}
            onValueChange={(v) => (v === "usd" || v === "cop") && setCurrency(v)}
            aria-label="Moneda principal"
          >
            <ToggleGroupItem value="usd">USD</ToggleGroupItem>
            <ToggleGroupItem value="cop">COP</ToggleGroupItem>
          </ToggleGroup>
        </Row>
      </Group>
    </Page>
  )
}
