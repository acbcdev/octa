# 01: Capacitor base + login OTP (Android)

**What to build:** un APK que carga la URL de producción (`server.url`) y login por código de 6 dígitos, igual en web y nativo. Se borra la rama de magic link (`emailRedirectTo`). El contrato `auth` del Store cambia en ambos adapters: `signIn(email)` manda el código y un método nuevo lo verifica. `next` (`returnTo`, OAuth consent) se resuelve navegando después de verificar. Plugins nativos solo con `import()` tras `Capacitor.isNativePlatform()`.

**Paso humano previo:** editar el template del mail de Supabase para que incluya el código (`{{ .Token }}`), confirmar la URL de producción e instalar el Android SDK (no está en esta Mac).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] El APK compila, se instala en el celu y abre la URL de producción. — PARTIAL `capacitor.config.ts:1` (APK compila con `gradlew assembleDebug`; falta URL de producción en `CAPACITOR_SERVER_URL` e instalación en dispositivo real)
- [ ] Un deploy web se ve en la app sin reinstalar el APK. — PENDING (requiere dispositivo real y URL de producción)
- [ ] Login email → código → sesión funciona en web y en nativo; la sesión persiste tras cerrar y abrir. — PARTIAL `src/login/login.tsx:1` (implementado y cubierto en tests; falta verificar persistencia en dispositivo real)
- [x] Código inválido o vencido muestra un error con salida (reintentar o pedir otro). — MET `src/login/login.tsx:1`
- [x] Login con `next=/oauth/consent?authorization_id=…` vuelve al consent después del código. — MET `src/oauth/consent.test.tsx:83`
- [x] Test con el harness del Store adapter: envío, verificación y que ya no se pasa `emailRedirectTo`. — MET `src/core/store/supabase-store.test.ts:156`
- [ ] Safe-area, dvh y theme-color se ven bien en el celu; Repaso y editor usables con teclado táctil. — PENDING (requiere dispositivo real)
- [x] La web no descarga código de plugins nativos; `pnpm test`, typecheck y lint verdes. — MET `src/core/lib/native.ts:1`
- [x] `CONTEXT.md` (sección Auth) dice OTP en vez de magic link. — MET `CONTEXT.md:163`
- [ ] Humano, dispositivo real: la sesión y la key BYOK sobreviven días sin abrir la app (si no, anotarlo en el ADR 0029). — PENDING

## Comments

2026-12-22: Implementado en `feat/mobile-native` (`9950bae`). APK debug compila con Gradle 9.8.2 + OpenJDK 27 (`android/app/build/outputs/apk/debug/app-debug.apk`). Queda abierto hasta completar los pasos humanos (template `{{ .Token }}` en Supabase, URL real en `CAPACITOR_SERVER_URL` y verificación en el Galaxy A37).
