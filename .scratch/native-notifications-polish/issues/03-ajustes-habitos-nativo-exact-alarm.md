# 03: Ajustes → Hábitos nativo: ocultar selector Web Audio y aviso de alarmas exactas

**What to build:** en Android nativo, Ajustes → Hábitos oculta el selector de sonidos Web Audio (que en nativo no tiene efecto) y muestra un bloque propio de aviso cuando el permiso de alarmas exactas está desactivado — independientemente de si el **Recordatorio diario** está prendido o apagado — explicando en voseo que la **Alarma del Cronómetro** puede llegar con demora y ofreciendo un botón que abre directamente la pantalla "Alarmas y recordatorios" de Android. Al conceder el permiso y volver a Octa, el aviso desaparece automáticamente. En web/desktop la pantalla no cambia en absoluto.

**Blocked by:** 02: Alarma del Cronómetro con audio propio, canal v2 y exactitud condicional

**Status:** ready-for-agent

- [x] Test: en web/desktop se mantiene visible el selector de sonidos de hábitos y nunca aparece el bloque de alarmas exactas ni se cargan plugins nativos. — MET `src/settings/habits.tsx:58-62`, `src/settings/habits.test.tsx:39-54`
- [x] Test: en nativo el selector de sonidos Web Audio queda oculto. — MET `src/settings/habits.tsx:58-62`, `src/settings/habits.test.tsx:56-65`
- [x] Test: en nativo, cuando el permiso de alarmas exactas devuelve `"denied"`, se muestra el bloque de aviso en voseo y su botón dispara la apertura de ajustes de alarmas exactas — tanto con el switch del **Recordatorio diario** apagado como prendido — sin bloquear el switch ni el uso del **Cronómetro**. — MET `src/settings/exact-alarm.tsx:31-44`, `src/settings/habits.test.tsx:67-102`
- [x] Test: en nativo, cuando el permiso de alarmas exactas devuelve `"granted"` o `"unavailable"`, el aviso no se muestra. — MET `src/settings/exact-alarm.tsx:31`, `src/settings/habits.test.tsx:104-122`
- [x] Test: al volver la app a primer plano (`visibilityState === "visible"`), se re-consulta el estado de alarmas exactas y el aviso desaparece automáticamente si pasó a `"granted"`. — MET `src/settings/exact-alarm.tsx:13-29`, `src/settings/habits.test.tsx:124-162`
- [ ] Verificación en dispositivo real (Galaxy A37 5G): tocar el botón abre "Alarmas y recordatorios" de Octa en Android y, al activar el permiso y volver a Octa, el aviso desaparece solo.

## Comments

- Todos los checkboxes de código y tests están `MET` en `feat/native-notifications-polish` (commit `539ebc1`, merge `8aa899a`, refactor `2d3e456` extrayendo `ExactAlarmGroup` a `src/settings/exact-alarm.tsx`). El ticket queda abierto hasta completar la verificación en dispositivo real (Galaxy A37 5G).
