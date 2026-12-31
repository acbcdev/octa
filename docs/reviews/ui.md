# UI

- [x] **El reloj muestra "90:00" en vez de "1:30:00"** — `src/habits/habit-timer.ts:L108-L114`
  **Por qué:** `formatClock` solo sabía de minutos; desde la hora el número de minutos crece sin límite.
  **Para qué:** que un hábito de más de una hora se lea de un vistazo (mismo reloj en tiles, MiniTimer y landing).

- [ ] **La tecla → no funciona con el diálogo de la nota abierto** — `src/review/review.tsx:L77`, `src/review/review.tsx:L131`, `src/review/note-dialog.tsx:L162`
  **Por qué:** el diálogo dice "Listo — → para la siguiente", pero el hotkey `right` de Review se apaga con `dialogOpen` y el diálogo no registra uno propio.
  **Para qué:** que la pista del teclado sea cierta. Propuesta: un `useHotkeys("right", …)` en `NoteDialog` con `enabled: open && marked && !confirming`, o quitar la pista.
