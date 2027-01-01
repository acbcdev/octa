import { lazy, Suspense, useEffect } from "react"
import { Navigate, Route, Routes } from "react-router-dom"
import { ErrorBoundary } from "@/core/components/error-boundary"
import { Review } from "@/review/review"
import { useHabitOverlay } from "@/habits/habit-overlay-context"
import { ChatRoute } from "@/agent/agent-sidebar"
import { NoteSkeleton } from "@/shell/skeletons"
import { ROUTES, sectionBoundaryKey } from "@/routes"

// Code splitting por ruta: tiptap/lowlight (el grueso del bundle) solo baja al abrir un notebook/nota.
// Review es la home → eager. Named exports → el .then adapta a { default }.
const Notebook = lazy(() => import("@/notebooks/notebook").then((m) => ({ default: m.Notebook })))
const Note = lazy(() => import("@/notes/note").then((m) => ({ default: m.Note })))
const Investments = lazy(() =>
  import("@/investments/investments").then((m) => ({ default: m.Investments })),
)
const Expenses = lazy(() => import("@/expenses/expenses").then((m) => ({ default: m.Expenses })))

export function ShellRoutes({
  pathname,
  focus,
  onExitFocus,
}: {
  pathname: string
  focus: boolean
  onExitFocus: () => void
}) {
  return (
    // ErrorBoundary por sección: un crash en Review/Notebook/Note no mata el sidebar.
    <ErrorBoundary key={sectionBoundaryKey(pathname)}>
      <Suspense fallback={<NoteSkeleton />}>
        <Routes>
          <Route path={ROUTES.home} element={<Review />} />
          <Route
            path={ROUTES.notebook}
            element={<Notebook focus={focus} onToggleFocus={onExitFocus} />}
          />
          <Route
            path={ROUTES.notebookNote}
            element={<Notebook focus={focus} onToggleFocus={onExitFocus} />}
          />
          {/* Solo para notas sin notebook (note.notebook_id null) — con notebook, la ruta principal
              es /notebook/:id/:noteId de arriba. */}
          <Route path={ROUTES.note} element={<Note focus={focus} onToggleFocus={onExitFocus} />} />
          <Route path={ROUTES.chat} element={<ChatRoute />} />
          {/* Suspense propio: el fallback común es el esqueleto de una nota. */}
          <Route
            path={ROUTES.investmentsAsset}
            element={
              <Suspense fallback={null}>
                <Investments />
              </Suspense>
            }
          />
          <Route
            path={ROUTES.expenses}
            element={
              <Suspense fallback={null}>
                <Expenses />
              </Suspense>
            }
          />
          <Route path={ROUTES.habits} element={<HabitsLink />} />
          <Route path="*" element={<Navigate to={ROUTES.home} replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  )
}

// Destino de los widgets de Hábitos y Stats: el dialog sobre Hoy, no una pantalla (ui-principles).
function HabitsLink() {
  const { openHabits } = useHabitOverlay()
  useEffect(() => openHabits("list"), [openHabits])
  return <Navigate to={ROUTES.home} replace />
}
