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

- [x] **"guardado HH:MM" aparece en la nota que acabas de abrir** — `src/notes/notes.api.ts:L281-L290`
  **Por qué:** al cambiar de nota con tipeo pendiente se guarda la saliente; cuando ese guardado terminaba, `setSavedAt` escribía la hora en el borrador de la nota nueva, que no se había tocado.
  **Para qué:** que el pie de la nota diga la verdad sobre ESA nota. Resuelto: solo marca si el id guardado sigue siendo el abierto (prueba en `notes.api.test.tsx`).

- [x] **Un autosave que falla no se reintenta y se pierde al salir** — `src/notes/notes.api.ts:L101`
  **Por qué:** `flushFor` usa el `timer` como bandera de "hay cambios" y lo borra antes del `mutate`; si el guardado falla (sin red) queda el toast, pero nada vuelve a marcar la nota como pendiente: si no escribes otra letra, cerrar o cambiar de nota no reintenta y el cambio se pierde.
  **Para qué:** no perder texto por un corte de red. Resuelto en `main` (40d46e7): el guardado se reintenta hasta que entra (pruebas en `notes.api.test.tsx`).

- [x] **Export .md rompe tildes y ñ en el nombre del archivo** — `src/core/lib/tiptap-markdown.ts:L515-L525`
  **Por qué:** `replace(/[^\w-]+/g, "-")` trata `\w` como ASCII: "Canción del año" bajaba como `Canci-n-del-a-o.md` y "¿Qué?" como `-Qu-.md`.
  **Para qué:** que el archivo exportado se llame como la nota. Resuelto: `markdownFileName` usa `\p{L}\p{M}\p{N}` (también con tildes en NFD), quita guiones de los bordes y cae a "nota" si no queda nada (prueba en `tiptap-markdown.test.ts`).

- [x] **↓ sobre un selector del hábito cambia de hábito y borra lo editado** — `src/habits/habits-dialog.tsx:L69-L80`
  **Por qué:** los atajos ↑/↓ del diálogo solo se apagaban en inputs; los Select de Radix son un `<button>` y abren con ↓, así que la misma tecla abría "Se mide en" o "Frecuencia" y saltaba al hábito siguiente, descartando el borrador.
  **Para qué:** que elegir la métrica o la frecuencia con el teclado funcione. Resuelto: ↑/↓ se ignoran sobre un `combobox` o la lista de un Select (prueba en `habits-dialog.test.tsx`).

- [x] **Una meta de tiempo que no es minutos enteros se reescribe sola** — `src/habits/habit-form.tsx:L132-L141`
  **Por qué:** el form muestra `round(target / 60)` y al guardar escribía `minutos × 60`; una meta de 90 s (el agente y el MCP escriben en segundos) abría el form ya "con cambios" y cambiar solo el nombre la subía a 120 s.
  **Para qué:** que editar el nombre o el ícono no toque la meta. Resuelto: si la métrica y el número no cambiaron se guarda la meta guardada tal cual (prueba en `habits-dialog.test.tsx`).

- [x] **El agente puede registrar "Leer notas" a mano y el día cuenta doble** — `src/habits/habits.tools.ts:L114-L121`, `src/core/store/derive.ts:L439-L449`
  **Por qué:** `get_habits` lista el hábito de lectura (`tracks = 'reads'`) y `log_habit_day` le escribía una fila en `habit_log`; `habitLog()` suma esas filas a las que salen de `read_log`, así que el día mostraba lecturas + lo registrado.
  **Para qué:** que la racha y el cumplimiento de lectura salgan solo de las notas leídas. Resuelto: `log_habit_day` rechaza ese hábito con un mensaje que el modelo lee (prueba en `habits.tools.test.ts`).
