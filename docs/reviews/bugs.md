# Bugs

- [x] **Compra con precio 0 deja el rendimiento en Infinity** — `src/investments/today.tsx:L131-L132`
  **Por qué:** `gain / paid` con `paid = 0` (regalo, airdrop) da `Infinity`; Dispersión usa `Math.abs(pct)` para la escala y el punto queda en `NaN`.
  **Para qué:** que una posición sin costo no rompa la vista de Dispersión ni muestre "∞ %".

- [ ] **Si falla el guardado al pausar se pierde el tiempo** — `src/habits/habit-timer.ts:L294-L295`
  **Por qué:** `writePause` dispara `setDay.mutate` y en la misma línea se borra `TIMER_KEY`; si el upsert falla no queda ni el timer ni el valor.
  **Para qué:** no perder minutos de un hábito por un error de red. Propuesta: borrar el timer en `onSuccess` o restaurarlo en `onError`.

- [ ] **Hábito archivado descarta el tiempo corriendo sin aviso** — `src/habits/habit-timer.ts:L300-L302`
  **Por qué:** si el hábito del timer ya no está en la lista, `running` es `null` y `writePause` no corre, pero el timer se reemplaza igual.
  **Para qué:** acreditar (o al menos avisar) el tiempo de un hábito archivado mientras corría.

- [x] **`startedDay` se acepta sin validar el tipo** — `src/habits/habit-timer.ts:L75-L87`
  **Por qué:** `JSON.parse(raw) as Timer` y `??=` solo cubren `undefined`/`null`; un `startedDay` numérico o vacío de un localStorage viejo pasaba como día de atribución.
  **Para qué:** que un timer guardado mal no escriba en un día inválido.

- [x] **Marcar leído sin red deja la nota como "Leído"** — `src/review/review-session.ts:L108-L126`
  **Por qué:** `markedIds` se actualizaba siempre; si el insert en `read_log` fallaba la nota quedaba "Leído" y el botón deshabilitado, sin reintento.
  **Para qué:** que un fallo devuelva la nota a "por leer" y avise, así se puede volver a marcar.

- [x] **El Agente y el MCP crean notas con un `position` repetido** — `src/notes/notes.tools.ts:L159`, `src/core/store/derive.ts:L52-L57`
  **Por qué:** `create_note` usaba `notebookNotes(...).length`; después de borrar una nota quedan huecos (p. ej. `[1, 2]`) y `length` (2) repetía el `position` de la última, así que la nota nueva no quedaba al final. La app ya usaba max+1.
  **Para qué:** que una nota creada desde el chat o desde el MCP caiga siempre al final del notebook. Resuelto: las dos rutas usan `nextNotePosition` (prueba en `notes.tools.test.ts`).

- [x] **"guardado HH:MM" aparece en la nota que acabas de abrir** — `src/notes/notes.api.ts:L215-L224`
  **Por qué:** al cambiar de nota con tipeo pendiente se guarda la saliente; cuando ese guardado terminaba, `setSavedAt` escribía la hora en el borrador de la nota nueva, que no se había tocado.
  **Para qué:** que el pie de la nota diga la verdad sobre ESA nota. Resuelto: solo marca si el id guardado sigue siendo el abierto (prueba en `notes.api.test.tsx`).

- [ ] **Un autosave que falla no se reintenta y se pierde al salir** — `src/notes/notes.api.ts:L209-L224`
  **Por qué:** `flushFor` usa el `timer` como bandera de "hay cambios" y lo borra antes del `mutate`; si el guardado falla (sin red) queda el toast, pero nada vuelve a marcar la nota como pendiente: si no escribes otra letra, cerrar o cambiar de nota no reintenta y el cambio se pierde.
  **Para qué:** no perder texto por un corte de red. Propuesta: un ref `dirty` separado del timer que solo se apaga en `onSuccess` del mismo id (y que el cleanup de cambio de nota guarde con el doc de esa nota, no con `doc.current`).

- [x] **Export .md rompe tildes y ñ en el nombre del archivo** — `src/core/lib/tiptap-markdown.ts:L515-L524`
  **Por qué:** `replace(/[^\w-]+/g, "-")` trata `\w` como ASCII: "Canción del año" bajaba como `Canci-n-del-a-o.md` y "¿Qué?" como `-Qu-.md`.
  **Para qué:** que el archivo exportado se llame como la nota. Resuelto: `markdownFileName` usa `\p{L}\p{N}`, quita guiones de los bordes y cae a "nota" si no queda nada (prueba en `tiptap-markdown.test.ts`).
