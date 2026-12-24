# 04: Elevar el zoom fullscreen de Habit y unificar el dueño del overlay

**What to build:** Elevar `HabitZoom` a un único host controlado por `habitId` a nivel de Shell (simétrico a `HabitTimerHost`), consolidar la presentación y acciones compartidas entre tarjeta y fila de lista de Habit eliminando el pass-through de ocho props, y enrutar la apertura de `HabitsDialog` desde la tira de hábitos al overlay único del Shell para que siempre haya un solo modal activo.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Abrir el modo fullscreen desde la tarjeta de Habit, la fila de lista o el mini-cronómetro del sidebar dispara una única función de apertura por `habitId` hacia `HabitZoomHost`, eliminando las tres copias locales de estado de zoom y el pasaje repetido de seis props. — MET src/habits/habit-zoom.tsx:16-30, src/app.tsx:41, src/app.tsx:84-99, src/app.tsx:270-272, src/habits/habit-tile-actions.tsx:44, src/habits/mini-timer.tsx:20, src/habits/habit-tiles.tsx:294, src/habits/habit-list.tsx:99
- [x] `HabitZoomHost` deriva en vivo el estado del hábito, su total y el reloj del `Cronómetro`, y gestiona entrada/salida de `Fullscreen` y `WakeLock` limpiamente al cerrar o salir con `Escape`. — MET src/habits/habit-zoom.tsx:35-63, src/habits/habit-zoom.tsx:89-142
- [x] La tarjeta y la fila de lista de Habit comparten su núcleo de acciones y presentación sin el módulo pass-through de ocho props (`HabitTileActions`), y un test verifica que ambas superficies abren el mismo `HabitZoomHost` con estado coherente. — MET src/habits/habit-tile-actions.tsx:31-48, src/habits/habit-tiles.tsx:294, src/habits/habit-list.tsx:99, src/habits/habit-zoom.test.tsx:134-163
- [x] Los botones "Todos" y "Nuevo" de la tira de hábitos abren el `HabitsDialog` único montado en `ShellOverlay`, eliminando el montaje local duplicado y preservando la invariante de un solo modal abierto a la vez. — MET src/app.tsx:85-88, src/app.tsx:267-269, src/habits/habit-tiles.tsx:43, src/habits/habit-tiles.tsx:108, src/habits/habit-tiles.tsx:135, src/habits/habit-tiles.tsx:144
- [x] Tests de integración vía `renderApp` y `localStore` (mockeando únicamente `Fullscreen` y `WakeLock` en el borde DOM) cubren apertura/cierre de `HabitZoom` desde las tres superficies y el dueño único de `HabitsDialog`. — MET src/habits/habit-zoom.test.tsx:103-297, src/habits/habit-tiles-timer.test.tsx:76-98

## Comments

- Critique #6 y #8 aplicados: `HabitZoomHost` vive dentro de la unión exclusiva de `ShellOverlay`; `HabitTile`, `HabitListRow` y `HabitTileActions` (estrechado de 8 a 5 props) permanecen separados sin archivo monolítico; se añadieron guarda `cancelled` en `WakeLock`, ownership tracking de `Fullscreen` (no rompe Focus Mode `?focus=1`) y autocierre al eliminar el hábito. Merge en `feat/architecture-review-4`: `10c03b4`.
