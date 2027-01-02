import { useMemo, useState, type ReactNode } from "react"
import { useMatch, useNavigate } from "react-router-dom"
import { route, ROUTES } from "@/routes"
import {
  Bookmark,
  Bot,
  CalendarClock,
  ChartNoAxesColumn,
  Command as CommandIcon,
  Flag,
  LogOut,
  Layers,
  LayoutDashboard,
  Maximize2,
  Moon,
  PanelLeft,
  Plus,
  Receipt,
  Settings as SettingsIcon,
  StickyNote,
  Sun,
  Target,
} from "lucide-react"
import { useAgentUi } from "@/agent/agent-ui-context"
import { ItemIcon } from "@/core/components/icon"
import { notebookJumps, useSidebarNotebookGroups } from "@/shell/sidebar-groups"
import { useSidebarCollapsed } from "@/core/hooks/use-sidebar-collapsed"
import { useTheme } from "@/core/hooks/use-theme"
import { mod } from "@/core/lib/utils"
import { store } from "@/core/store"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/core/ui/command"
import { Kbd, KbdGroup } from "@/core/ui/kbd"
import { useNotebooks } from "@/notebooks/notebooks.api"
import { useAllNoteRefs, useCreateNote } from "@/notes/notes.api"

export type PaletteOverlay = "cheat" | "settings" | "habits-list" | "habits-new"

type Action = {
  group: string
  label: string
  hint?: string // contexto en gris tras el label (ej. el notebook de una nota); también se filtra
  icon?: ReactNode
  kbd?: string
  run: () => void
}

const MAX = 50 // tope de resultados al buscar
const PREVIEW = 5 // items por grupo de datos cuando no hay query

// Filtro propio: cmdk monta y puntúa TODOS los items, y en cada tecla reordena el DOM item por
// item — con ~1.500 notas la palette tarda en abrir y va a tirones. Acá matcheamos por substring
// (todas las palabras del query) y cortamos, así nunca hay más de ~50 nodos en el DOM.
// ponytail: sin scoring ni ranking; si "los 50 primeros" deja fuera lo que buscás, ahí sí FTS.
function filterActions(actions: Action[], q: string): Action[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)

  // Sin query: solo los últimos de cada grupo. Notas y notebooks vienen ordenados por `position`
  // ascendente y `position` se appendea al crear, así que el final = lo más nuevo.
  // Los grupos fijos (Acciones, Vista…) salen enteros.
  if (!words.length) {
    const byGroup = new Map<string, Action[]>()
    for (const a of actions) byGroup.set(a.group, [...(byGroup.get(a.group) ?? []), a])
    return [...byGroup.values()].flatMap((items) =>
      ["Notebooks", "Notas"].includes(items[0].group) ? items.slice(-PREVIEW) : items,
    )
  }

  const hits: Action[] = []
  for (const a of actions) {
    const hay = `${a.group} ${a.label} ${a.hint ?? ""}`.toLowerCase()
    if (words.every((w) => hay.includes(w)) && hits.push(a) === MAX) break
  }
  return hits
}

function usePaletteActions({
  onOverlay,
  onEnterFocus,
}: {
  onOverlay: (overlay: PaletteOverlay) => void
  onEnterFocus: () => void
}): Action[] {
  const navigate = useNavigate()
  // "Nueva nota" en la palette solo dentro de un notebook: ⌘N es del browser (ADR 0024).
  const notebookId = useMatch(ROUTES.notebookWildcard)?.params.id
  // Focus mode sólo existe con una nota abierta: en el home escondía el chrome sin salida.
  const inNote = useMatch(ROUTES.notebookNote)
  const inStandaloneNote = useMatch(ROUTES.note)
  const noteOpen = !!(inNote || inStandaloneNote)

  const { data: notebooks = [] } = useNotebooks()
  const groups = useSidebarNotebookGroups(notebooks)
  const { data: notes = [] } = useAllNoteRefs()
  const createNote = useCreateNote()
  const [collapsed, setCollapsed] = useSidebarCollapsed()
  const [dark, toggleTheme] = useTheme()
  const { open: agentOpen, toggle: toggleAgent } = useAgentUi()

  return useMemo(() => {
    const jumps = notebookJumps(groups.flatMap((g) => g.notebooks))
    const notebookName = new Map(notebooks.map((c) => [c.id, c.name]))
    const jumpKey = new Map(jumps.map(([n, c]) => [c.id, `G ${n}`]))

    return [
      {
        group: "Acciones",
        label: "Nuevo notebook",
        kbd: "N",
        icon: <Plus />,
        run: () => navigate(route.home({ newNotebook: true })),
      },
      {
        group: "Acciones",
        label: "Nuevo hábito",
        icon: <Target />,
        run: () => onOverlay("habits-new"),
      },
      {
        group: "Acciones",
        label: "Hábitos",
        hint: "gestionar",
        icon: <Target />,
        run: () => onOverlay("habits-list"),
      },
      {
        group: "Acciones",
        label: "Nueva flashcard",
        icon: <Layers />,
        run: () => navigate(route.home({ newFlashcard: true })),
      },
      {
        group: "Acciones",
        label: "Nueva meta",
        icon: <Flag />,
        run: () => navigate(route.home({ newGoal: true })),
      },
      {
        group: "Acciones",
        label: "Agregar suscripción o fecha",
        kbd: "S",
        icon: <CalendarClock />,
        run: () => navigate(route.home({ newDue: true })),
      },
      {
        group: "Acciones",
        label: "Guardar para ver luego",
        kbd: "V",
        icon: <Bookmark />,
        run: () => navigate(route.home({ save: true })),
      },
      {
        group: "Acciones",
        label: "Inversiones",
        kbd: "G I",
        hint: store.mode === "local" ? "requiere cuenta" : undefined,
        icon: <ChartNoAxesColumn />,
        run: () => navigate(ROUTES.investments),
      },
      {
        group: "Acciones",
        label: "Gastos",
        kbd: "G E",
        icon: <Receipt />,
        run: () => navigate(ROUTES.expenses),
      },
      {
        group: "Acciones",
        label: "Organizar Hoy",
        icon: <LayoutDashboard />,
        run: () => navigate(route.home({ arrange: true })),
      },
      ...(notebookId
        ? [
            {
              group: "Acciones",
              label: "Nueva nota",
              icon: <Plus />,
              run: () => {
                // mutateAsync: la paleta se desmonta al cerrar, pero la navegación corre igual.
                void createNote.mutateAsync(notebookId).then(
                  (note) => navigate(route.notebook(notebookId, note.id)),
                  () => {},
                )
              },
            },
          ]
        : []),
      ...notebooks.map((c) => ({
        group: "Notebooks",
        label: c.name,
        kbd: jumpKey.get(c.id),
        icon: <ItemIcon icon={c.icon} />,
        run: () => navigate(route.notebook(c.id)),
      })),
      ...notes.map((n) => ({
        group: "Notas",
        label: n.title || "(sin título)",
        hint: n.notebook_id ? notebookName.get(n.notebook_id) : undefined,
        icon: <StickyNote />,
        run: () => navigate(route.note(n.id, n.notebook_id)),
      })),
      {
        group: "Vista",
        label: collapsed ? "Expandir sidebar" : "Colapsar sidebar",
        icon: <PanelLeft />,
        run: () => setCollapsed((c) => !c),
      },
      {
        group: "Vista",
        label: dark ? "Tema claro" : "Tema oscuro",
        icon: dark ? <Sun /> : <Moon />,
        run: toggleTheme,
      },
      ...(noteOpen
        ? [
            {
              group: "Vista",
              label: "Focus mode",
              kbd: mod("Shift+F"),
              icon: <Maximize2 />,
              run: onEnterFocus,
            },
          ]
        : []),
      {
        group: "Vista",
        label: agentOpen ? "Cerrar Agente" : "Abrir Agente",
        kbd: mod("."),
        icon: <Bot />,
        run: toggleAgent,
      },
      {
        group: "Vista",
        label: "Atajos de teclado",
        kbd: mod("/"),
        icon: <CommandIcon />,
        run: () => onOverlay("cheat"),
      },
      {
        group: "Vista",
        label: "Ajustes",
        kbd: mod(","),
        icon: <SettingsIcon />,
        run: () => onOverlay("settings"),
      },
      {
        group: "Cuenta",
        label: store.mode === "local" ? "Salir del modo local" : "Cerrar sesión",
        icon: <LogOut />,
        run: () => store.auth.signOut(),
      },
    ]
  }, [
    notebooks,
    groups,
    notes,
    notebookId,
    noteOpen,
    collapsed,
    dark,
    agentOpen,
    navigate,
    createNote,
    setCollapsed,
    toggleTheme,
    toggleAgent,
    onOverlay,
    onEnterFocus,
  ])
}

// ⌘K: navegar, acciones y salto directo a cualquier notebook o nota. Es la búsqueda del MVP —
// filtra sobre lo que ya está en caché de TanStack Query, sin FTS ni scoring (CONTEXT: datos chicos).
export function CommandPalette({
  onClose,
  onOverlay,
  onEnterFocus,
}: {
  onClose: () => void
  onOverlay: (overlay: PaletteOverlay) => void
  onEnterFocus: () => void
}) {
  const [q, setQ] = useState("")
  const actions = usePaletteActions({ onOverlay, onEnterFocus })
  const hits = filterActions(actions, q)

  // Un grupo por `group`, en el orden en que aparecen en `actions`.
  const groups = new Map<string, Action[]>()
  for (const a of hits) groups.set(a.group, [...(groups.get(a.group) ?? []), a])

  return (
    <CommandDialog
      open
      onOpenChange={(open) => !open && onClose()}
      className="w-[660px] max-w-[92vw] bg-popover/70 backdrop-blur-2xl backdrop-saturate-150 sm:max-w-[660px]"
    >
      {/* El `CommandDialog` del registry no monta el root de cmdk, solo el diálogo. */}
      <Command shouldFilter={false} className="bg-transparent p-0">
        <CommandInput value={q} onValueChange={setQ} placeholder="Buscar" />
        <CommandList className="max-h-[min(420px,calc(var(--spacing-safe-screen)-7rem))] p-1.5">
          <CommandEmpty>Sin resultados para “{q}”.</CommandEmpty>
          {[...groups].map(([group, items]) => (
            <CommandGroup key={group} heading={group}>
              {items.map((a, i) => (
                <CommandItem
                  key={group + a.label + i}
                  // El value es lo que cmdk filtra: incluye el grupo para que "notas" matchee las
                  // notas aunque no aparezca en ningún label.
                  value={`${group} ${a.label}`}
                  onSelect={() => {
                    onClose()
                    a.run()
                  }}
                  className="h-10 gap-3 px-3 data-selected:bg-foreground/9"
                >
                  <span className="flex w-5 shrink-0 justify-center text-muted-foreground">
                    {a.icon}
                  </span>
                  <span className="flex-1 truncate">
                    {a.label}
                    {a.hint && <span className="text-xs text-muted-foreground"> · {a.hint}</span>}
                  </span>
                  {a.kbd && (
                    // "G H" es secuencia (G, después H): se muestra como chord G → H.
                    <CommandShortcut className="tracking-normal max-md:hidden">
                      <KbdGroup>
                        {a.kbd.split(" ").map((k, j) => (
                          <span key={k} className="flex items-center gap-1">
                            {j > 0 && "→"}
                            <Kbd className="border border-foreground/18 bg-transparent group-data-selected/command-item:text-foreground">
                              {k}
                            </Kbd>
                          </span>
                        ))}
                      </KbdGroup>
                    </CommandShortcut>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
