import {
  ChartNoAxesColumn,
  MessageSquare,
  Plus,
  Receipt,
  Search,
  type LucideIcon,
} from "lucide-react"
import type { SidebarGroupId, SidebarItemId } from "@/core/hooks/use-sidebar-prefs"

// Nombre e ícono de cada entrada: los comparten el sidebar, el drawer de mobile y Ajustes.
export const ITEM: Record<SidebarItemId, { label: string; icon: LucideIcon }> = {
  new: { label: "Nuevo notebook", icon: Plus },
  search: { label: "Buscar", icon: Search },
  chat: { label: "Chat", icon: MessageSquare },
  investments: { label: "Inversiones", icon: ChartNoAxesColumn },
  expenses: { label: "Gastos", icon: Receipt },
}

export const GROUP: Record<SidebarGroupId, { label: string }> = {
  pinned: { label: "Fijado" },
  active: { label: "Activos" },
  recent: { label: "Recientes" },
  chats: { label: "Chats" },
}

// En mobile, Buscar y el Agente viven en el dock: el drawer no los repite.
const DOCK_ONLY = new Set<SidebarItemId | SidebarGroupId>(["search", "chat", "chats"])
export const inDrawer = ({ id }: { id: SidebarItemId | SidebarGroupId }) => !DOCK_ONLY.has(id)
