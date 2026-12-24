# 03: Ajustes → Hábitos nativo: ocultar selector Web Audio y aviso de alarmas exactas

**What to build:** en Android nativo, Ajustes → Hábitos oculta el selector de sonidos Web Audio (que en nativo no tiene efecto) y muestra un bloque propio de aviso cuando el permiso de alarmas exactas está desactivado — independientemente de si el **Recordatorio diario** está prendido o apagado — explicando en voseo que la **Alarma del Cronómetro** puede llegar con demora y ofreciendo un botón que abre directamente la pantalla "Alarmas y recordatorios" de Android. Al conceder el permiso y volver a Octa, el aviso desaparece automáticamente. En web/desktop la pantalla no cambia en absoluto.

**Blocked by:** 02: Alarma del Cronómetro con audio propio, canal v2 y exactitud condicional

**Status:** ready-for-agent

- [ ] Test: en web/desktop se mantiene visible el selector de sonidos de hábitos y nunca aparece el bloque de alarmas exactas ni se cargan plugins nativos.
- [ ] Test: en nativo el selector de sonidos Web Audio queda oculto.
- [ ] Test: en nativo, cuando el permiso de alarmas exactas devuelve `"denied"`, se muestra el bloque de aviso en voseo y su botón dispara la apertura de ajustes de alarmas exactas — tanto con el switch del **Recordatorio diario** apagado como prendido — sin bloquear el switch ni el uso del **Cronómetro**.
- [ ] Test: en nativo, cuando el permiso de alarmas exactas devuelve `"granted"` o `"unavailable"`, el aviso no se muestra.
- [ ] Test: al volver la app a primer plano (`visibilityState === "visible"`), se re-consulta el estado de alarmas exactas y el aviso desaparece automáticamente si pasó a `"granted"`.
- [ ] Verificación en dispositivo real (Galaxy A37 5G): tocar el botón abre "Alarmas y recordatorios" de Octa en Android y, al activar el permiso y volver a Octa, el aviso desaparece solo.
