# Spec: Sonidos, ícono y alarmas exactas en notificaciones Android

**Status:** ready-for-agent

## Problem Statement

El **Recordatorio diario** y la **Alarma del Cronómetro** ya programan notificaciones locales en Android, pero les faltan tres piezas para funcionar de forma confiable y distinguible en el uso diario:

- Ambos canales de notificación se crean sin archivo de audio propio, por lo que suenan con el tono genérico del sistema (indistinguible de cualquier otra app) y la Alarma del Cronómetro no tiene el tono característico de unos segundos definido en ADR 0029.
- Las notificaciones locales no tienen un `smallIcon` monocromo propio de Octa, por lo que Android muestra un ícono genérico en la barra de estado.
- En Android 12+ (incluido Samsung One UI en el Galaxy A37), las alarmas exactas requieren el permiso especial `SCHEDULE_EXACT_ALARM`. Hoy la app solo chequea el permiso general de notificaciones: si el permiso de alarmas exactas no está concedido, Android degrada la Alarma del Cronómetro en silencio a una alarma inexacta que puede sonar varios minutos tarde, sin avisarle al usuario ni darle forma de habilitarlo.

## Solution

Completar la configuración nativa de notificaciones locales en Android:

- Incluir dos sonidos propios empaquetados como recursos nativos de Android: uno breve y sobrio para el **Recordatorio diario** y otro distintivo de unos segundos para la **Alarma del Cronómetro**, asignados a sus respectivos canales.
- Configurar un ícono monocromo vectorial de Octa como `smallIcon` por defecto para todas las notificaciones locales.
- Detectar el estado del permiso de alarmas exactas en Ajustes → Hábitos (solo en nativo): si no está habilitado, mostrar una explicación clara en voseo y un botón que abre directamente la pantalla de "Alarmas y recordatorios" de Android, refrescando el estado al volver a la app.

## User Stories

1. Como usuario de Android, quiero que el **Recordatorio diario** suene con un tono propio y breve de Octa, para reconocerlo sin mirar el teléfono y sin que sea invasivo.
2. Como usuario de Android, quiero que la **Alarma del Cronómetro** suene con un tono propio y más notorio de unos segundos, para enterarme de inmediato cuando completé la meta de un hábito de tiempo aunque el teléfono esté bloqueado o apoyado lejos.
3. Como usuario de Android, quiero que los dos canales ("Recordatorios" y "Timer") tengan sonidos distintos entre sí, para diferenciar al instante un aviso de fin de sesión del recordatorio diario.
4. Como usuario de Android que ya instaló una versión previa del APK donde los canales se crearon sin sonido, quiero que al actualizar al nuevo APK ambos canales adopten los sonidos propios automáticamente sin tener que borrar los datos de la app.
5. Como usuario de Android, quiero ver el ícono monocromo de Octa en la barra de estado y en el encabezado de cada notificación, para identificar las notificaciones de Octa entre el resto de las apps.
6. Como usuario de Android, quiero que la **Alarma del Cronómetro** suene una sola vez al cumplirse el `deadline` y que, si abro la app tarde, siga acreditando todo el tiempo transcurrido y mostrando solo el toast sin un segundo sonido.
7. Como usuario de Android, quiero que el **Recordatorio diario** siga omitiendo el aviso de hoy cuando ya cumplí todos mis hábitos `good` diarios (incluida la **Meta de lectura**), y siga cancelando todo al apagar el switch en Ajustes.
8. Como usuario de Android 12+, quiero ver en Ajustes → Hábitos un aviso claro si el permiso de alarmas exactas está desactivado, explicando que sin él la **Alarma del Cronómetro** puede llegar con demora.
9. Como usuario de Android 12+, quiero poder tocar un botón en ese aviso para abrir directamente los ajustes de "Alarmas y recordatorios" de Octa en Android, para habilitarlo sin buscarlo manualmente en la configuración del teléfono.
10. Como usuario de Android 12+, quiero que al habilitar el permiso en Android y volver a Octa el aviso desaparezca automáticamente, para confirmar que quedó listo.
11. Como usuario de Android, quiero que si inicio un **Cronómetro** sin el permiso de alarmas exactas habilitado, el cronómetro funcione igual sin crashear y programe el aviso con la mejor precisión disponible del sistema.
12. Como usuario web/desktop, quiero que el comportamiento de `webTimerEffects` y de Ajustes → Hábitos no cambie en absoluto y que la web nunca cargue el plugin de notificaciones locales.
13. Como usuario con un APK viejo ejecutando una web nueva, quiero que si el APK no soporta la consulta de alarmas exactas o los nuevos canales, la app no muestre errores falsos ni crashee.

## Implementation Decisions

- **Recursos de audio propios:** generar dos archivos `.wav` livianos mediante un script determinista (síntesis limpia en el estilo sobrio de Octa, commiteados en `android/app/src/main/res/raw/`): `octa_reminder.wav` (~0.5 s, chime suave y breve para el **Recordatorio diario**) y `octa_timer.wav` (~2.5–3 s, secuencia clara repetida 2–3 veces para la **Alarma del Cronómetro**).
- **Canales versionados con sonido:** pasar explícitamente el campo `sound` al crear ambos canales en Android (`reminders_v2` con `octa_reminder.wav` y `timer_v2` con `octa_timer.wav`). Como Android congela el sonido de un `NotificationChannel` una vez creado, versionar los identificadores de canal y borrar los canales v1 heredados (`reminders` y `timer` vía `deleteChannel`, ignorando errores si no existen o en APKs viejos) para garantizar que una actualización del APK adopte el sonido propio sin reinstalar desde cero.
- **Ícono monocromo de notificación (`smallIcon`):** agregar el drawable vectorial monocromo `ic_stat_octa` (solo blanco/alfa sobre fondo transparente con el pulpo de Octa, cumpliendo las guías de Android) y configurarlo como `smallIcon` por defecto en `plugins.LocalNotifications` de `capacitor.config.ts`, evitando repetirlo en cada llamada de `schedule`.
- **Soporte y política de `SCHEDULE_EXACT_ALARM` (Capacitor 9):** en `@capacitor/local-notifications@9.x`, `isExactNotification` es `true` por defecto y llamar a `schedule()` sin el permiso concedido abre automáticamente la pantalla de Ajustes de Android. Para evitar que un sync en background o iniciar un cronómetro saque al usuario de la app:
  - Exponer dos operaciones livianas detrás de `isNative()` en el módulo de notificaciones (envolviendo `checkExactNotificationSetting` y `changeExactNotificationSetting`): consultar el estado devolviendo `"granted" | "denied" | "unavailable"` (devolviendo `"unavailable"` en web, en APKs sin el método o ante fallo) y abrir la pantalla del sistema de forma segura (no-op si no está disponible).
  - **Recordatorio diario:** pasar siempre `isExactNotification: false` (un recordatorio diario tolera margen y nunca debe interrumpir al usuario abriendo Ajustes).
  - **Alarma del Cronómetro:** consultar `checkExactNotificationSetting()` antes de `schedule()` — usar `isExactNotification: true` cuando está `"granted"` y `isExactNotification: false` cuando está `"denied"` o `"unavailable"`, para que dar Play nunca saque al usuario de la app y degrade limpiamente a inexacta.
- **Integración en Ajustes → Hábitos:**
  - Ocultar la fila `"Sonido de hábitos"` (`SoundPicker` de Web Audio) cuando `isNative()` es `true`, porque en Android el sonido viene fijo por canal y ese control no tiene efecto.
  - Mostrar en nativo un bloque propio de aviso de alarmas exactas **siempre que `exact_alarm === "denied"`** (independiente de si el switch del **Recordatorio diario** está prendido, ya que impacta a la **Alarma del Cronómetro**), consultando al montar y al volver la app a primer plano (`visibilitychange`), con explicación en voseo y botón para abrir los ajustes de Android (`changeExactNotificationSetting`). No bloquear el uso del **Cronómetro** ni el switch del **Recordatorio diario**.
- **Contratos preservados:**
  - `planNotifications` sigue siendo una función pura sin cambios en sus reglas de negocio (ADR 0029: solo hábitos `good` con `period: "day"`, incluida **Meta de lectura**, sin filtrar por `Habit.days`, 7 días hacia adelante, mensajes rotativos en voseo).
  - El port `TimerEffects` (`onStart`, `onCancel`, `onFinish`) y `webTimerEffects` no cambian de firma ni de comportamiento en web.
  - Los rangos de IDs (`2000..2006` para recordatorios y `9001` para el timer) se mantienen disjuntos.

## Testing Decisions

- **Criterio de buen test:** validar contratos observables en los límites públicos existentes (argumentos enviados al plugin al crear canales y programar notificaciones, renderizado condicional de Ajustes → Hábitos y disparo de acciones), sin acoplar los tests a detalles internos de colas o caché de promesas.
- **Módulos a testear (reutilizando los seams existentes, sin crear nuevos):**
  - **`createNativeTimerEffects` (via port `NativeTimerPlugin`):** verificar que `onStart` crea el canal `timer_v2` con `octa_timer.wav`, limpia el canal v1 si existe, consulta `checkExactNotificationSetting` para pasar `isExactNotification: true` cuando está `"granted"` y `false` cuando está `"denied"`, programa en el `deadline` usando `timer_v2`, cancela el anterior, y no falla si el plugin rechaza o falta un método.
  - **`syncDailyReminders` (stubbeando `@capacitor/local-notifications` en el borde):** verificar que crea el canal `reminders_v2` con `octa_reminder.wav`, limpia el canal v1 si existe, programa las notificaciones planificadas en `reminders_v2` con `isExactNotification: false`, reemplaza sin duplicar, cancela al apagar y es no-op en web.
  - **`HabitsPage` (Ajustes → Hábitos):** verificar que `SoundPicker` se oculta en nativo y se mantiene en web; verificar en nativo que cuando `exact_alarm` es `"denied"` se muestra el bloque de aviso (incluso con el **Recordatorio diario** apagado) y el botón llama a abrir la configuración de alarmas exactas; cuando es `"granted"` o `"unavailable"` (o en web) no se muestra el aviso; al volver a `visibilityState === "visible"` re-consulta el permiso y actualiza la vista.
- **Prior art en el codebase:** seguir el patrón exacto de los tests existentes de `native-timer-effects` y `reminder-plan`.
- **Verificación en dispositivo real (Galaxy A37 5G):** confirmar ambos sonidos propios con la app cerrada y la pantalla bloqueada, comprobar que el `smallIcon` monocromo se ve nítido en la barra de estado, y probar la Alarma del Cronómetro con ahorro de batería de Samsung y permiso de alarmas exactas concedido.

## Out of Scope

- Selector de sonido in-app o sonidos distintos por hábito (fuera de alcance en ADR 0029).
- Alarma a pantalla completa tipo despertador que suene en loop hasta descartarla.
- Notificaciones push remotas.
- Hora de recordatorio por hábito, segundo aviso diario o alertas de "racha en peligro".
- Notificaciones en iOS.

## Further Notes

- Cierra los pendientes de código registrados en `.scratch/mobile-native/issues/02-recordatorio-diario.md` y `.scratch/mobile-native/issues/03-alarma-del-timer.md` (archivos de audio en `res/raw/` y `sound` en ambos canales) y la nota de `SCHEDULE_EXACT_ALARM` del ticket 03.
- En Android 14+ (Samsung One UI), conviene documentar en la verificación en dispositivo real si además de `SCHEDULE_EXACT_ALARM` hace falta configurar la batería de Octa como "Sin restricciones" para evitar demoras por Doze.
