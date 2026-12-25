import { useLocalStorage, type Codec } from "@/core/hooks/use-stored"

// "bita-sb" = "1" colapsado. Un solo dueño: el shell (⌘B, trigger) y Ajustes leen y escriben
// el mismo valor, así que no divergen.
const codec: Codec<boolean> = { parse: (raw) => raw === "1", serialize: (v) => (v ? "1" : "0") }

export const useSidebarCollapsed = () => useLocalStorage("bita-sb", codec)
