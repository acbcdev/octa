# 04 — Sección Conexiones MCP en Ajustes (`listGrants` / `revokeGrant`)

Status: resolved
Blocked by: 03

## Contexto

Parte de [spec.md](../spec.md). Reutiliza el seam OAuth del `Store` creado en el ticket 03 para que
el usuario vea y revoque clientes MCP autorizados desde el dialog **Ajustes** (`src/settings/settings.tsx`).

## Requisitos

- Agregar página **Conexiones MCP** bajo el grupo `Agente` en `src/settings/settings.tsx`.
- Leer grants con `listGrants()` (vía TanStack Query o hook consistente con `settings/`).
- Mostrar nombre del cliente, fecha/scopes otorgados y botón **Revocar** con confirmación inline.
- Al revocar, llamar `revokeGrant({ clientId })` y refrescar la lista; mostrar toast de éxito/error.
- Estados vacíos y modo local claros (en modo local explicar que solo aplica con Supabase).
- Seguir `docs/design-system.md` y `docs/ui-principles.md`.

## Criterios de aceptación

- [x] La pestaña aparece en Ajustes bajo `Agente` sin crear una nueva ruta de app. — MET src/settings/settings.tsx:39, src/settings/settings.tsx:70, src/settings/settings.tsx:101, src/settings/settings.tsx:111-113
- [x] Lista los clientes devueltos por `listGrants()` con estado vacío cuando no hay ninguno. — MET src/settings/mcp-connections.tsx:152-156, src/settings/mcp-connections.tsx:72, src/settings/mcp-connections.test.tsx:92-137
- [x] **Revocar** llama `revokeGrant({ clientId })` solo tras confirmación y quita el cliente de la lista. — MET src/settings/mcp-connections.tsx:45-66, src/settings/mcp-connections.tsx:110-143, src/core/store/supabase-store.ts:103, src/settings/mcp-connections.test.tsx:154-238
- [x] En modo local muestra aviso informativo sin llamar a Supabase. — MET src/settings/mcp-connections.tsx:151-156, src/settings/mcp-connections.tsx:163-176, src/settings/mcp-connections.test.tsx:63-90
- [x] Tests cubren lista con items, vacío, revocación y modo local; `pnpm typecheck`, `pnpm lint` y `pnpm test` pasan. — MET src/settings/mcp-connections.test.tsx:63-238
