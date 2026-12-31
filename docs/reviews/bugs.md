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
