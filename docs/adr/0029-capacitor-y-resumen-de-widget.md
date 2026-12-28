# ADR 0029 — Capacitor + Resumen de widget como cache de solo lectura

**Status:** Accepted (2026-11-26), revisado 2026-12-21: solo Android, `server.url` en vez de `dist/`
embebido, cuatro widgets, recordatorio sin `days`. No reabre ADR 0004: la app sigue **online-only**.

La app se empaqueta en **Android** con **Capacitor** para tener notificaciones con la app cerrada,
sonido propio y widgets, que la PWA no da. El APK carga la **URL de producción** (`server.url`): un
deploy web actualiza la app sola, y solo un cambio nativo (plugin, widget) pide un APK nuevo. Los
plugins se cargan con `import()` detrás de `isNative()`, y todo lo exclusivo del APK entra por
`src/shell/native-shell.tsx` con `lazy()`, así la web no los descarga.

Los widgets, uno por módulo (Hábitos, Stats, Repaso, Notebooks), son Kotlin **sin lógica de
dominio**: leen un **Resumen de widget**, JSON que la app arma con `buildWidgetSummary(snapshot, now)`
(`src/core/native/widget/summary.ts`, función pura que **compone** `derive.ts`, sin matemática nueva) y
escribe vía un puente nativo a SharedPreferences. Lleva su `day`: si no coincide con hoy, los widgets
con números del día muestran "abrí la app" en vez de números viejos. Es cache de solo lectura,
**no** fuente de verdad ni sync: Supabase manda.

## Considered Options

- **`dist/` embebido** (la decisión original): cada cambio de UI pediría compilar e instalar un APK.
  Hoy la PWA se actualiza sola y perder eso es peor que lo que se gana: la app ya es online-only.
- **iOS**: diferido. Pide cuenta Apple Developer de pago y widgets en Swift, y el usuario tiene un
  Android (Galaxy A37 5G). Se reabre cuando haya un iPhone en uso real.
- **Fetch nativo desde el widget**: más fresco, pero reimplementa racha / cumplimiento /
  `frozenTarget` en Kotlin (ADR 0003 existe para no derivar en dos lugares).
- **`@capacitor/background-runner`** (JS en background, reusa `derive.ts`): mínimo 15 min, auth en un
  runner aislado sin `localStorage`. **Diferido**, solo si el desfase desktop→celular molesta de verdad.
- **React Native / Tauri Mobile**: reescribir UI; Tiptap no existe en RN.

## Consecuencias

- Capacitor no recomienda `server.url` para producción. Aceptado para un usuario con APK propio: un
  deploy roto rompe también la app del celu, y la web desplegada tiene que tolerar un APK más viejo
  (plugin o método ausente = no-op, no crash).
- El widget se refresca al instante cuando algo cambia **en la app** y al volver a primer plano;
  cambios hechos desde desktop aparecen cuando se abre la app.
- Login por **OTP de 6 dígitos** (`verifyOtp`) en vez de magic link: el link del mail abriría el
  navegador, y la sesión quedaría ahí y no en la app.
- Notificaciones **solo locales**. Un sonido custom por canal, dos canales. En nativo se oculta el
  selector de sonidos Web Audio (`SoundPicker` en Ajustes → Hábitos) porque los tonos viven fijos en
  cada canal Android. Solo dos momentos:
  Además, mientras corre un Cronómetro hay una notificación fija y silenciosa con cronómetro nativo
  (`TimerNotificationPlugin.kt`): Android pinta los segundos, sin foreground service. No es un aviso:
  refleja el reloj de la app y se quita sola al llegar a la meta.
  Pausar y Reanudar corren en un receiver nativo aunque la app esté cerrada: mueven la notificación y
  la alarma al instante, y guardan la hora del toque para que la web acredite el tiempo al abrirse.

  1. **Alarma del Cronómetro**: adapter nativo del port `TimerEffects`, programada en el `deadline`
     al dar play, cancelada al pausar. Solo hábitos `good` por debajo de la meta. Usa alarma exacta
     (`isExactNotification: true`) solo cuando `SCHEDULE_EXACT_ALARM` ya está concedido; si no,
     degrada a inexacta sin abrir Ajustes por sorpresa (habilitar exactas es opt-in desde Ajustes).
     Suena una vez, no es un despertador a pantalla completa. Si la app se abre tarde, el
     auto-finish acredita **todo** lo transcurrido hasta abrir, no hasta el `deadline` (decisión
     explícita, igual que en web).
  2. **Recordatorio diario**: switch y hora en Ajustes (`localStorage`), apagado por default. Se
     programan 7 días en cada apertura como notificaciones inexactas (`isExactNotification: false`)
     y se omite hoy si ya no queda ningún hábito `good` diario sin cumplir. No usa `Habit.days`, que
     siempre es `null`. Cuerpo genérico de un pool rotativo en voseo (el texto queda congelado al
     programar, así que sin nombres ni conteos).
  Hora por hábito, segundo aviso y "racha en peligro" quedan fuera hasta que un caso real los pida.
- Cumplir desde desktop sin abrir la app en el celu no cancela el recordatorio de hoy.
- Puente nativo propio mínimo: `WidgetBridge.setSummary(json)` guarda y recarga los widgets.
- Sesión de Supabase y key BYOK (ADR 0027) viven en el `localStorage` del WebView, separado del de la
  PWA: al instalar el APK hay que loguearse y pegar la key de nuevo. Si el SO lo evicta, otra vez.
  Se verifica en dispositivo real.
