# UI

- [x] **El reloj muestra "90:00" en vez de "1:30:00"** — `src/habits/habit-timer.ts:L108-L114`
  **Por qué:** `formatClock` solo sabía de minutos; desde la hora el número de minutos crece sin límite.
  **Para qué:** que un hábito de más de una hora se lea de un vistazo (mismo reloj en tiles, MiniTimer y landing).

- [ ] **La tecla → no funciona con el diálogo de la nota abierto** — `src/review/review.tsx:L77`, `src/review/review.tsx:L131`, `src/review/note-dialog.tsx:L162`
  **Por qué:** el diálogo dice "Listo — → para la siguiente", pero el hotkey `right` de Review se apaga con `dialogOpen` y el diálogo no registra uno propio.
  **Para qué:** que la pista del teclado sea cierta. Propuesta: un `useHotkeys("right", …)` en `NoteDialog` con `enabled: open && marked && !confirming`, o quitar la pista.

- [ ] **Type-to-focus se come la primera letra en Chrome y Firefox de escritorio** — `src/notes/use-type-to-focus.ts:L35-L41`, `src/core/editor/editor.tsx:L326-L328`
  **Por qué:** `focusEnd` usa `focus("end")` de Tiptap, que en escritorio fuera de Safari enfoca dentro de un `requestAnimationFrame` (`@tiptap/core` 3.31, `commands/focus.ts`). La letra se inserta en el mismo evento de teclado, antes de ese frame, así que cae en el `body` y se pierde; el `await setTimeout(0)` de después no cambia nada. La prueba lo tapa: espera el foco con `waitFor` y agrega la letra a mano.
  **Para qué:** que "entro a la nota y escribo" no pierda la primera letra (es el atajo central de ADR 0017). Propuesta: en `focusEnd` llamar también `editor.view.focus()` de forma síncrona y borrar el `await`; confirmarlo con una prueba de Playwright en Chromium (aquí no había navegador para correrla).

- [x] **La lista de hábitos no se puede recorrer con lector de pantalla** — `src/habits/habits-dialog.tsx:L117-L126`
  **Por qué:** era un `listbox` con `option` que no reciben foco ni tenían `aria-activedescendant` (los `id="habit-opt-…"` ya estaban pero nadie los usaba); ↑/↓ cambiaban la selección sin que nada lo anunciara.
  **Para qué:** que con teclado y lector se sepa qué hábito está abierto. Resuelto: la lista es enfocable, con anillo de foco y `aria-activedescendant` en la opción activa (prueba en `habits-dialog.test.tsx`).
