# 03 — Ruta `/oauth/consent` en la app React

Status: resolved
Blocked by: 02

## Contexto

Parte de [spec.md](../spec.md). Supabase redirige a `/oauth/consent?authorization_id=...` cuando un
cliente MCP inicia el flujo OAuth 2.1. `src/login/return-to.ts` ya preserva `?next=` con query params
tras el magic link.

## Requisitos

- Agregar un seam mínimo en `Store` (o adapter Supabase) para las operaciones OAuth del usuario:
  - `getAuthorizationDetails(authorizationId)`
  - `approveAuthorization(authorizationId)`
  - `denyAuthorization(authorizationId)`
  - (y `listGrants` / `revokeGrant` para el ticket 04 — en el adapter local son no-op / error claro).
  - Respetar el principio de que ninguna pantalla importa `supabase-js` directo (`CONTEXT.md`).
- Agregar ruta `/oauth/consent` en `src/app.tsx` (fuera de `Shell`, como `/login`, con lazy load).
- Estados de la pantalla (siguiendo `docs/design-system.md` y `docs/ui-principles.md`):
  - Sin sesión → redirige a `/login?next=/oauth/consent?authorization_id=...`.
  - Si `getAuthorizationDetails` devuelve `redirect_url` (ya consentido) → redirige inmediatamente.
  - Si requiere consentimiento → muestra nombre del cliente, `redirect_uri` (origen visible para
    evitar phishing), scopes solicitados (explicando que el acceso opera sobre tus notas, notebooks
    y hábitos bajo tu cuenta), y botones **Autorizar** / **Rechazar**.
  - Sin `authorization_id`, expirado o inválido → mensaje de error claro en español.
  - Modo local → explica que OAuth solo funciona con Supabase.

## Criterios de aceptación

- [x] Ningún archivo de `src/login/` o `src/oauth/` importa `@supabase/supabase-js` directo. — MET src/oauth/consent.tsx:1-7
- [x] Sin sesión, entrar a `/oauth/consent?authorization_id=abc` redirige a `/login?next=...` y al volver conserva `authorization_id=abc`. — MET src/app.tsx:60-82, src/core/store/supabase-store.ts:49-59, src/login/login.tsx:36, src/oauth/consent.test.tsx:83-113
- [x] Con `redirect_url` en la respuesta de `getAuthorizationDetails`, navega directo al cliente. — MET src/oauth/consent.tsx:63-68, src/oauth/consent.test.tsx:115-125
- [x] Click en **Autorizar** llama `approveAuthorization` y redirige a la URL devuelta; **Rechazar** llama `denyAuthorization` y redirige. — MET src/oauth/consent.tsx:80-92, src/oauth/consent.test.tsx:127-165
- [x] Parámetro `authorization_id` faltante o error del server muestra estado de error legible (sin pantalla en blanco). — MET src/oauth/consent.tsx:19-28, src/oauth/consent.tsx:139-160, src/oauth/consent.test.tsx:181-198
- [x] Tests unitarios/de componente cubriendo los 4 estados; `pnpm typecheck`, `pnpm lint` y `pnpm test` pasan. — MET src/oauth/consent.test.tsx:83-208

## Comments

Fix de code review aplicado en `600a57c` (`feat/mcp-oauth`): `store.auth.signIn(email, next?)` (`src/core/store/types.ts:161`, `src/core/store/supabase-store.ts:49-59`) preserva el `next` validado por `returnTo()` en `emailRedirectTo` para que un magic link real vuelva a `/oauth/consent?authorization_id=...` (rechazando URLs cross-origin o `/login`). También se ajustó `src/oauth/consent.tsx` al design system (`rounded-xl`, sin `bg-destructive/10`) y se extrajeron `formatOrigin` / `ScopePills` a `src/oauth/shared.tsx`.
