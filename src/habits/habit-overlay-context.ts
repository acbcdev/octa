import { createContext, useContext } from "react"

// Seam de overlays de hábitos hacia ShellOverlay: una sola función para abrir HabitZoom por
// habitId y una para abrir el HabitsDialog único, respetando la invariante de un solo modal.
export type HabitOverlayActions = {
  openZoom: (habitId: string) => void
  openHabits: (mode: "list" | "new") => void
}

const noop = () => {}

export const HabitOverlayContext = createContext<HabitOverlayActions>({
  openZoom: noop,
  openHabits: noop,
})

export function useHabitOverlay() {
  return useContext(HabitOverlayContext)
}
