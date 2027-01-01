import { useMemo, useState } from "react"
import {
  ChartNoAxesColumn,
  Check,
  MessageSquare,
  ChevronRight,
  ChevronsUpDown,
  HardDrive,
  LogOut,
  Settings as SettingsIcon,
  Moon,
  MoreHorizontal,
  Pin,
  PinOff,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Sun,
} from "lucide-react"
import { NavLink, useLocation } from "react-router-dom"
import { ROUTES } from "@/routes"
import { SidebarGroupSkeleton } from "@/shell/skeletons"
import { readSample, useSaveSample } from "@/core/lib/sample"
import { store } from "@/core/store"
import { CHATS_KEY, chatTitle, parseChats } from "@/core/agent/chats"
import { useChatNavigation } from "@/agent/agent-ui-context"
import { useStored } from "@/core/hooks/use-stored"
import { useTheme } from "@/core/hooks/use-theme"
import { ItemIcon } from "@/core/components/icon"
import { MiniTimer } from "@/habits/mini-timer"
import { Badge } from "@/core/ui/badge"
import { toggleNotebookDone, useUpdateNotebook } from "@/notebooks/notebooks.api"
import { togglePinnedNotebook, usePinnedNotebookIds } from "@/notebooks/pinned-notebooks"
import { Button } from "@/core/ui/button"
import { Kbd } from "@/core/ui/kbd"
import { mod } from "@/core/lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/core/ui/collapsible"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/core/ui/dropdown-menu"
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  Sidebar as SidebarRoot,
  SidebarTrigger,
  useSidebar,
} from "@/core/ui/sidebar"
import { MobileDrawer } from "@/shell/mobile-drawer"
import type { Notebook } from "@/core/types/database"
import { sidebarNotebookGroups } from "./sidebar-groups"

// La ruta activa la marca `NavLink` con aria-current="page"; el estilo cuelga de ahí en vez de
// pasarle `isActive` al botón, que obligaría a recalcular el match acá.
const ACTIVE =
  "aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-medium aria-[current=page]:text-sidebar-accent-foreground"

// Fila del sidebar (variante "Afinado", prototipo sidebar-index): escala del registry (h-8/13px,
// íconos 16px) — a 15px/20px el sidebar pesaba más que la nota. Hover a media intensidad: así el
// activo es el único sólido y dos filas resaltadas contiguas no se leen iguales.
const ROW = "h-8 text-sm hover:bg-sidebar-accent/50 [&_svg]:size-4"

// Sidebar del diseño: nav de 2 items + notebooks activos + menú de cuenta al pie. Colapsado se oculta
// entero (offcanvas, chrome mínimo, ui-principles #3). El estado colapsado lo controla App.
// Inline y no <img>: el svg usa currentColor, así hereda el color en dark mode.
export function Logo({ className = "size-6" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      className={className}
    >
      <path d="M7 15c0-5 4-8.5 9-8.5s9 3.5 9 8.5" />
      <path d="M7 15c0 2.8-1.6 4-3 5.2M25 15c0 2.8 1.6 4 3 5.2" />
      <path d="M11 16.5c0 4-1 6-2.5 8M16 17v9M21 16.5c0 4 1 6 2.5 8" />
      <circle cx="12.8" cy="11.5" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="19.2" cy="11.5" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function Sidebar({
  notebooks,
  loading,
  email,
  onLogout,
  onSettings,
  onSearch,
}: {
  notebooks: Notebook[]
  loading: boolean
  email: string
  onLogout: () => void
  onSettings: () => void
  onSearch: () => void
}) {
  const [dark, toggleTheme] = useTheme()
  const pinnedIds = usePinnedNotebookIds()
  const { pinned, active, recent } = sidebarNotebookGroups(notebooks, pinnedIds)
  const sample = readSample().sidebar
  const [fijadoOpen, setFijadoOpen] = useState(sample.pinned.open)
  const [activosOpen, setActivosOpen] = useState(sample.active.open)
  const [recientesOpen, setRecientesOpen] = useState(sample.recent.open)
  const [chatsOpen, setChatsOpen] = useState(sample.chats.open)
  const { showChat, linkOptions } = useChatNavigation()
  const rawChats = useStored(CHATS_KEY)
  // Solo chats con mensajes (un chat vacío no tiene título), los más recientes primero.
  const chats = useMemo(
    () =>
      parseChats(rawChats)
        .filter((c) => c.messages.length > 0)
        .toSorted((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 5),
    [rawChats],
  )
  // Filas y abierto/cerrado de cada grupo (sample.ts): el skeleton dibuja lo que el usuario dejó.
  useSaveSample(!loading, {
    sidebar: {
      pinned: { rows: pinned.length, open: fijadoOpen },
      active: { rows: active.length, open: activosOpen },
      recent: { rows: recent.length, open: recientesOpen },
      chats: { rows: chats.length, open: chatsOpen },
    },
  })
  const { pathname } = useLocation()
  const local = store.mode === "local"
  const ThemeIcon = dark ? Sun : Moon
  const themeLabel = dark ? "Tema claro" : "Tema oscuro"
  const { isMobile } = useSidebar()

  // Mobile: drawer propio (filas de 2 líneas, cuenta + Ajustes al pie). Desktop: el de abajo.
  if (isMobile)
    return (
      <MobileDrawer
        notebooks={notebooks}
        email={email}
        onLogout={onLogout}
        onSettings={onSettings}
      />
    )

  return (
    <SidebarRoot collapsible="offcanvas">
      <SidebarHeader className="flex-row items-center justify-between gap-0 pt-4 pr-2 pb-2 pl-4">
        <NavLink to="/" aria-label="Inicio" className="flex items-center gap-2">
          <Logo />
          <span className="text-lg font-semibold tracking-tight">Octa</span>
        </NavLink>
        <SidebarTrigger />
      </SidebarHeader>

      <SidebarContent>
        {/* Fijo arriba y siempre visible (estilo "Chat nuevo"): con 0 notebooks es lo único que hay,
            así el sidebar vacío no queda en blanco. */}
        <SidebarGroup className="pb-0">
          <SidebarMenu className="gap-0.5">
            <SidebarMenuItem>
              <SidebarMenuButton asChild className={ROW}>
                <NavLink to="/?new=1">
                  <Plus />
                  <span>Nuevo notebook</span>
                  <Kbd className="ml-auto opacity-0 group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100">
                    N
                  </Kbd>
                </NavLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton className={ROW} onClick={onSearch}>
                <Search />
                <span>Buscar</span>
                <Kbd className="ml-auto opacity-0 group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100">
                  {mod("K")}
                </Kbd>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton className={ROW} onClick={() => showChat(crypto.randomUUID())}>
                <MessageSquare />
                <span>Chat</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton asChild className={`${ROW} ${ACTIVE} transition-none`}>
                <NavLink to={ROUTES.investments}>
                  <ChartNoAxesColumn />
                  <span>Inversiones</span>
                  {local && <Badge className="ml-auto">Requiere cuenta</Badge>}
                </NavLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton asChild className={`${ROW} ${ACTIVE} transition-none`}>
                <NavLink to={ROUTES.expenses}>
                  <Receipt />
                  <span>Gastos</span>
                </NavLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
        {/* `min-h-0` para que este bloque sea el que se achica y scrollea: sin eso el footer
            (menú de cuenta) se va abajo del viewport cuando hay muchos notebooks. */}
        <div className="flex min-h-0 flex-col overflow-y-auto">
          {loading ? (
            <>
              <SidebarGroupSkeleton label="Fijado" {...sample.pinned} />
              <SidebarGroupSkeleton label="Activos" {...sample.active} />
              <SidebarGroupSkeleton label="Recientes" {...sample.recent} />
            </>
          ) : (
            <>
              <NotebookGroup
                label="Fijado"
                notebooks={pinned}
                pinned
                open={fijadoOpen}
                onOpenChange={setFijadoOpen}
              />
              <NotebookGroup
                label="Activos"
                notebooks={active}
                pinned={false}
                open={activosOpen}
                onOpenChange={setActivosOpen}
              />
              <NotebookGroup
                label="Recientes"
                notebooks={recent}
                pinned={false}
                open={recientesOpen}
                onOpenChange={setRecientesOpen}
              />
              {chats.length > 0 && (
                <SidebarSection label="Chats" open={chatsOpen} onOpenChange={setChatsOpen}>
                  {chats.map((c) => (
                    <SidebarMenuItem key={c.id}>
                      <SidebarMenuButton asChild className={`${ROW} ${ACTIVE} transition-none`}>
                        <NavLink to={`/chat/${c.id}`} {...linkOptions}>
                          <span>{chatTitle(c.messages)}</span>
                        </NavLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarSection>
              )}
            </>
          )}
        </div>
      </SidebarContent>

      {/* El hueco de arriba del footer: visible también sin cronómetro corriendo. En Hoy no: la tira
          de Hábitos ya lo muestra (redundante). */}
      {pathname !== "/" && (
        <div className="relative px-2 pb-2 empty:hidden">
          <MiniTimer />
        </div>
      )}

      <SidebarFooter className="border-t p-2">
        <div className="flex items-center gap-1">
          <SidebarMenu className="min-w-0 flex-1">
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  {/* rounded-lg y no pill: a 48px de alto el full se veía apretado contra el avatar. */}
                  <SidebarMenuButton size="lg" className="gap-2.5 rounded-lg px-2.5">
                    {/* Modo local: el "email" es el placeholder "local", así que en vez de una "L"
                      sin sentido se dice dónde viven los datos. */}
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-sidebar-accent text-xs font-medium uppercase">
                      {local ? <HardDrive className="size-4" /> : email.charAt(0)}
                    </span>
                    {local ? (
                      <span className="grid leading-tight">
                        <span className="truncate">Modo local</span>
                        <span className="truncate text-xs text-muted-foreground">
                          Solo en este navegador
                        </span>
                      </span>
                    ) : (
                      <span className="truncate">{email}</span>
                    )}
                    <ChevronsUpDown className="ml-auto" />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                {/* Se abre hacia arriba/al lado según el lado libre: al pie del sidebar no hay espacio abajo. */}
                <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-56">
                  <DropdownMenuItem onClick={toggleTheme}>
                    <ThemeIcon />
                    {themeLabel}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={onSettings}>
                    <SettingsIcon />
                    Ajustes
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={onLogout}>
                    <LogOut />
                    Salir
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
          <DockButton label="Ajustes" kbd={mod(",")} onClick={onSettings}>
            <SettingsIcon />
          </DockButton>
        </div>
      </SidebarFooter>
    </SidebarRoot>
  )
}

// Botón de icono del footer con tooltip.
function DockButton({
  label,
  kbd,
  onClick,
  children,
}: {
  label: string
  kbd?: string
  onClick?: () => void
  children: React.ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          className="text-muted-foreground aria-[current=page]:bg-sidebar-accent aria-[current=page]:text-foreground [&_svg]:size-4"
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top">
        {label}
        {kbd && <Kbd className="ml-2">{kbd}</Kbd>}
      </TooltipContent>
    </Tooltip>
  )
}

// Un grupo colapsable de notebooks (Fijado/Activos/Recientes) — mismo shell para los tres, cambia
// la lista y si el ítem ya está fijado (para mostrar Pin o PinOff). Vacío no renderiza nada.
function NotebookGroup({
  label,
  notebooks,
  pinned,
  open,
  onOpenChange,
}: {
  label: string
  notebooks: Notebook[]
  pinned: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  if (notebooks.length === 0) return null

  return (
    <SidebarSection label={label} open={open} onOpenChange={onOpenChange}>
      {notebooks.map((c) => (
        <NotebookMenuItem key={c.id} notebook={c} pinned={pinned} />
      ))}
    </SidebarSection>
  )
}

// Shell colapsable de un grupo del sidebar (Fijado/Activos/Recientes/Chats).
function SidebarSection({
  label,
  open,
  onOpenChange,
  children,
}: {
  label: string
  open: boolean
  onOpenChange: (open: boolean) => void
  children: React.ReactNode
}) {
  return (
    <SidebarGroup className="pb-0">
      <Collapsible open={open} onOpenChange={onOpenChange}>
        <CollapsibleTrigger asChild>
          {/* Área de click a todo el ancho, sin efecto de hover: así el header no se confunde con
              una fila de notebook. */}
          <SidebarGroupLabel
            asChild
            className="w-full cursor-pointer text-xs text-muted-foreground"
          >
            <button type="button">
              <ChevronRight
                size={12}
                className={`mr-1 shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
              />
              {label}
            </button>
          </SidebarGroupLabel>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarGroupContent>
            <SidebarMenu>{children}</SidebarMenu>
          </SidebarGroupContent>
        </CollapsibleContent>
      </Collapsible>
    </SidebarGroup>
  )
}

// Fila de notebook dentro de un NotebookGroup: pin y menú aparecen al hover, y recién ahí el nombre
// cede ancho (`pr` sólo en hover). Con el `pr-8` fijo de SidebarMenuAction el nombre se truncaba
// siempre para reservarle lugar a un botón invisible.
function NotebookMenuItem({ notebook, pinned }: { notebook: Notebook; pinned: boolean }) {
  const updateNotebook = useUpdateNotebook()
  const done = notebook.status === "done"

  return (
    <SidebarMenuItem>
      {/* `hidden: false` pisa el default de SidebarMenuButton (tooltip sólo con sidebar colapsado):
          acá el nombre del notebook se trunca también estando abierto, así que el tooltip hace falta. */}
      <SidebarMenuButton
        asChild
        tooltip={{ children: notebook.name, hidden: false }}
        className={`${ROW} ${ACTIVE} transition-none pointer-coarse:pr-15 group-focus-within/menu-item:pr-15 group-hover/menu-item:pr-15 group-has-data-[state=open]/menu-item:pr-15`}
      >
        <NavLink to={`/notebook/${notebook.id}`}>
          <ItemIcon icon={notebook.icon} className="size-5" />
          <span>{notebook.name}</span>
        </NavLink>
      </SidebarMenuButton>
      {/* `data-[state=open]` mantiene las acciones visibles mientras el menú está abierto: si no,
          al mover el mouse al dropdown la fila pierde el hover y los botones desaparecen. */}
      <div className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center gap-0.5 opacity-0 pointer-coarse:opacity-100 group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100 group-has-data-[state=open]/menu-item:opacity-100">
        <Button
          variant="ghost"
          size="icon-xs"
          className="[&_svg]:size-4"
          aria-label={pinned ? `Desfijar ${notebook.name}` : `Fijar ${notebook.name}`}
          onClick={() => togglePinnedNotebook(notebook.id)}
        >
          {pinned ? <PinOff /> : <Pin />}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              className="[&_svg]:size-4"
              aria-label={`Acciones de ${notebook.name}`}
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="right" align="start" className="w-52">
            <DropdownMenuItem onSelect={() => togglePinnedNotebook(notebook.id)}>
              {pinned ? <PinOff /> : <Pin />}
              {pinned ? "Desfijar" : "Fijar"}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => updateNotebook.mutate(toggleNotebookDone(notebook))}>
              {done ? <RotateCcw /> : <Check />}
              {done ? "Reabrir notebook" : "Marcar finalizado"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </SidebarMenuItem>
  )
}
