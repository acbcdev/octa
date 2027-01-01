import { useEffect, useMemo } from "react"
import {
  Check,
  ChevronsUpDown,
  HardDrive,
  LogOut,
  Moon,
  MoreHorizontal,
  Pin,
  PinOff,
  RotateCcw,
  Settings as SettingsIcon,
  Sun,
} from "lucide-react"
import { Link, NavLink, useLocation } from "react-router-dom"
import { route, ROUTES } from "@/routes"
import { Dialog as DialogPrimitive } from "radix-ui"
import { store } from "@/core/store"
import { Logo } from "@/shell/sidebar"
import { useSidebarPrefs, type SidebarItemId } from "@/core/hooks/use-sidebar-prefs"
import { GROUP, inDrawer, ITEM } from "@/shell/sidebar-entries"
import { useSidebarNotebookGroups } from "@/shell/sidebar-groups"
import { ItemIcon } from "@/core/components/icon"
import { toggleNotebookDone, useUpdateNotebook } from "@/notebooks/notebooks.api"
import { togglePinnedNotebook, usePinnedNotebookIds } from "@/notebooks/pinned-notebooks"
import { useAllNoteRefs } from "@/notes/notes.api"
import { useSidebar } from "@/core/ui/sidebar"
import { useOverlayBackHandler } from "@/core/lib/overlay-stack"
import { useTheme } from "@/core/hooks/use-theme"
import { Badge } from "@/core/ui/badge"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/core/ui/dropdown-menu"
import type { Notebook } from "@/core/types/database"

const LINK: Partial<Record<SidebarItemId, string>> = {
  new: route.home({ newNotebook: true }),
  investments: ROUTES.investments,
  expenses: ROUTES.expenses,
}

// Drawer del sidebar en mobile (prototipo mobile-drawer, variante "Detalle" + footer "Perfil").
// Se abre desde el ≡ del dock (openMobile). Filas de 2 líneas: nombre completo + fuente · notas.
// Sin Buscar ni trigger: los dos viven en el dock.
export function MobileDrawer({
  notebooks,
  email,
  onLogout,
  onSettings,
}: {
  notebooks: Notebook[]
  email: string
  onLogout: () => void
  onSettings: () => void
}) {
  const [dark, toggleTheme] = useTheme()
  const { openMobile, setOpenMobile } = useSidebar()
  const location = useLocation()
  // Navegar cierra el drawer. Por `key` y no pathname: "Nuevo notebook" (/?new=1) desde el home
  // no cambia el pathname.
  useEffect(() => setOpenMobile(false), [location.key, setOpenMobile])
  useOverlayBackHandler(openMobile, () => setOpenMobile(false))

  const pinnedIds = usePinnedNotebookIds()
  const [prefs] = useSidebarPrefs()
  const groups = useSidebarNotebookGroups(notebooks)
  const { data: notes = [] } = useAllNoteRefs()
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const n of notes) if (n.notebook_id) m.set(n.notebook_id, (m.get(n.notebook_id) ?? 0) + 1)
    return m
  }, [notes])
  const local = store.mode === "local"

  return (
    <DialogPrimitive.Root open={openMobile} onOpenChange={setOpenMobile}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/20 animation-duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          // Sin autofocus: con touch el primer foco pintaba un anillo sobre el primer grupo.
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="fixed inset-y-0 left-0 z-50 flex w-[min(20rem,85vw)] flex-col border-r bg-sidebar pt-safe-0 pl-safe-0 text-sidebar-foreground outline-none animation-duration-200 [animation-timing-function:var(--ease-drawer)] data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:animate-in data-[state=open]:slide-in-from-left motion-reduce:animate-none"
        >
          <DialogPrimitive.Title className="sr-only">Menú</DialogPrimitive.Title>
          <div className="flex h-14 shrink-0 items-center px-4">
            <Link to="/" className="flex items-center gap-2">
              <Logo />
              <span className="text-lg font-semibold tracking-tight">Octa</span>
            </Link>
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-2 pb-4">
            {prefs.items
              .filter((i) => i.visible && inDrawer(i))
              .map(({ id }) => {
                const { label, icon: Icon } = ITEM[id]
                return (
                  <NavLink
                    key={id}
                    to={LINK[id] ?? ROUTES.home}
                    // "Nuevo notebook" es una acción sobre el home, no el lugar donde estás.
                    aria-current={id === "new" ? false : undefined}
                    className="flex h-11 shrink-0 items-center gap-3 rounded-pill px-3 text-base text-muted-foreground active:bg-muted aria-[current=page]:bg-muted aria-[current=page]:text-foreground"
                  >
                    <Icon className="size-5" />
                    {label}
                    {id === "investments" && local && (
                      <Badge className="ml-auto">Requiere cuenta</Badge>
                    )}
                  </NavLink>
                )
              })}
            {groups.map(
              ({ id, notebooks: list }) =>
                list.length > 0 && (
                  <section key={id} className="mt-2">
                    <div className="flex h-8 items-end px-3 pb-1 text-xs font-medium text-muted-foreground">
                      {GROUP[id].label}
                      <span className="ml-auto font-mono tracking-normal">{list.length}</span>
                    </div>
                    {list.map((n) => (
                      <Row
                        key={n.id}
                        notebook={n}
                        pinned={pinnedIds.includes(n.id)}
                        notes={counts.get(n.id) ?? 0}
                      />
                    ))}
                  </section>
                ),
            )}
          </div>

          {/* Cuenta + Ajustes destacado. Tema y Salir en el menú de cuenta: no se tocan sin querer. */}
          <div className="flex shrink-0 items-center gap-1 border-t px-2 pt-2 pb-safe-2">
            <DropdownMenu>
              <DropdownMenuTrigger className="flex h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-2 text-left active:bg-muted">
                <span className="grid size-8 shrink-0 place-items-center rounded-pill bg-muted text-xs font-medium uppercase">
                  {local ? <HardDrive className="size-4" /> : email.charAt(0)}
                </span>
                <span className="grid min-w-0 leading-tight">
                  <span className="truncate text-sm">{local ? "Modo local" : email}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {local ? "Solo en este navegador" : "Cuenta en la nube"}
                  </span>
                </span>
                <ChevronsUpDown className="ml-auto size-4 shrink-0 text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="w-56">
                <DropdownMenuItem onSelect={toggleTheme}>
                  {dark ? <Sun /> : <Moon />}
                  {dark ? "Tema claro" : "Tema oscuro"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onLogout}>
                  <LogOut />
                  Salir
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <button
              type="button"
              aria-label="Ajustes"
              // Cierra antes: Ajustes no abre con el drawer atrás (ux-audit P2-4).
              onClick={() => {
                setOpenMobile(false)
                onSettings()
              }}
              className="grid size-12 shrink-0 cursor-pointer place-items-center rounded-pill bg-muted text-foreground transition-[scale] duration-150 ease-out active:scale-95"
            >
              <SettingsIcon className="size-5" />
            </button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function Row({ notebook, pinned, notes }: { notebook: Notebook; pinned: boolean; notes: number }) {
  const update = useUpdateNotebook()
  const done = notebook.status === "done"
  const meta = [notebook.source, `${notes} ${notes === 1 ? "nota" : "notas"}`]
    .filter(Boolean)
    .join(" · ")
  return (
    <div className="flex items-center">
      <NavLink
        to={`/notebook/${notebook.id}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2.5 active:bg-muted aria-[current=page]:bg-muted"
      >
        <ItemIcon icon={notebook.icon} className="size-9 shrink-0" />
        <span className="grid min-w-0 gap-0.5">
          <span className="line-clamp-2 text-base leading-snug">{notebook.name}</span>
          <span className="truncate text-xs text-muted-foreground">{meta}</span>
        </span>
      </NavLink>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Acciones de ${notebook.name}`}
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-pill text-muted-foreground active:bg-muted"
        >
          <MoreHorizontal className="size-5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onSelect={() => togglePinnedNotebook(notebook.id)}>
            {pinned ? <PinOff /> : <Pin />}
            {pinned ? "Desfijar" : "Fijar"}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => update.mutate(toggleNotebookDone(notebook))}>
            {done ? <RotateCcw /> : <Check />}
            {done ? "Reabrir notebook" : "Marcar finalizado"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
