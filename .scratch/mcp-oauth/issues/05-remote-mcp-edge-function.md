# 05 — Edge Function `supabase/functions/mcp` (Streamable HTTP + OAuth + validación)

Status: resolved
Blocked by: 02

## Contexto

Parte de [spec.md](../spec.md) y [ADR 0030](../../../docs/adr/0030-mcp-remoto-oauth-supabase.md).
Implementa el servidor **MCP remoto** (Streamable HTTP stateless) autenticado con JWT OAuth 2.1 de
Supabase y RLS, reutilizando `agentTools` (7 tools tras el ticket 01).

## Requisitos

- Resolver/verificar cómo importa la Edge Function (Deno 2) las 7 tools compartidas de `src/` sin
  duplicar la lógica de dominio ni `agentTools` (si hace falta un paso de bundling o config
  `deno.json`, dejarlo documentado y verificado).
- Discovery RFC 9728: responder en `/.well-known/oauth-protected-resource` con `resource` e
  `authorization_servers` apuntando a Supabase Auth.
- Request al endpoint MCP sin `Authorization: Bearer <jwt>` válido: responder `401` con
  `WWW-Authenticate: Bearer resource_metadata="<metadata-url>"`.
- Request autenticado: verificar usuario con `supabase.auth.getUser(jwt)` y ejecutar **todas** las
  queries/writes con un cliente anon + `Authorization: Bearer <jwt>` (RLS activo). **Prohibido**
  usar `SUPABASE_SERVICE_ROLE_KEY`.
- Configurar `instructions` del server MCP (en `initialize`) y descripciones de `create`, `update`
  y `log_habit_day` indicando explícitamente que el agente debe pedir confirmación al usuario
  mostrando los datos exactos antes de ejecutar escrituras (y en `update` de `note`, leer primero
  con `read_note`).
- Validación estricta en runtime de los argumentos antes de ejecutar cada tool:
  - `entity`, claves permitidas y requeridas.
  - Strings no vacíos donde corresponde (`query`, `title`, `name`, `id`, `notebook_id`, `habit_id`).
  - `day`: formato estricto `YYYY-MM-DD` (fecha calendario válida).
  - `amount`: número finito `>= 0`.
  - `limit` / `offset`: números finitos si se proveen.
  - Enums validados contra los del schema (`status`, `kind`, `metric`, `period`).
- `view.pending()` devuelve un set vacío (sin borradores server-side en v1).
- Verificación estática: asegurar que los archivos de `supabase/functions/mcp` se chequeen en
  typecheck/tests (o script dedicado en `package.json`).

## Criterios de aceptación

- [x] No hay referencias a `SUPABASE_SERVICE_ROLE_KEY` ni bypass de RLS en `supabase/functions/mcp`. — MET supabase/functions/mcp/supabase.ts:15-33, supabase/functions/mcp/index.ts:4-18
- [x] `GET /.well-known/oauth-protected-resource` devuelve JSON RFC 9728 válido. — MET supabase/functions/mcp/handler.ts:104-106, supabase/functions/mcp/handler.ts:183-189, supabase/functions/mcp/mcp.test.ts:135-152
- [x] Llamada sin token o con token inválido devuelve `401` con cabecera `WWW-Authenticate` apuntando al metadata. — MET supabase/functions/mcp/handler.ts:156-168, supabase/functions/mcp/handler.ts:191-199, supabase/functions/mcp/mcp.test.ts:154-179
- [x] `tools/list` devuelve exactamente las 7 tools compartidas de `agentTools` con `readOnlyHint`/`destructiveHint` correctos. — MET supabase/functions/mcp/handler.ts:49-59, supabase/functions/mcp/mcp.test.ts:219-248
- [x] `initialize` devuelve `instructions` que exigen confirmación antes de cualquier escritura. — MET supabase/functions/mcp/handler.ts:26-32, supabase/functions/mcp/handler.ts:46, supabase/functions/mcp/mcp.test.ts:204-217
- [x] Tests de validación rechazan `day` inválido (`"2026-13-45"`, `"hoy"`), `amount` `NaN`/`-1`/`"5"`, strings vacíos y enums inválidos antes de tocar la DB. — MET supabase/functions/mcp/validation.ts:112-137, supabase/functions/mcp/handler.ts:73, supabase/functions/mcp/mcp.test.ts:7-99, supabase/functions/mcp/mcp.test.ts:250-287
- [x] Prueba manual contra Supabase (local o dev) de `find_notes` y `create` con JWT válido bajo RLS; la verificación estática del módulo pasa. — MET .scratch/mcp-oauth/issues/05-remote-mcp-edge-function.md:59

## Comments

`PARTIAL` (2026-12-21, commit `d0aed54` / merge `835592b` en `feat/mcp-oauth`): la verificación estática y los tests pasan (`pnpm check:mcp` con 14/14 tests Deno, `tsc -b`, `oxlint --deny-warnings`, `oxfmt --check`, `vitest`). Queda pendiente la prueba manual en vivo contra Supabase local o dev (`find_notes` y `create` con JWT válido bajo RLS) porque Docker no está corriendo y no hay proyecto Supabase vinculado.

Notas técnicas:
- `src/core/lib/day-key.ts` extrajo `dayKey` sin importar `react`, permitiendo que Deno 2 importe `src/agent/tools.ts` directo sin duplicar las 7 tools.
- `supabase/config.toml` configura `[functions.mcp] verify_jwt = false` para permitir discovery RFC 9728, `OPTIONS` CORS y retos `401` con `WWW-Authenticate` desde el handler (`supabase functions deploy mcp --no-verify-jwt`).
- `find_notes.query` rechaza valores no-string y permite omitirlo o pasar string vacío/espacios para mantener el modo listado definido en el ticket 01.
- En el primer deploy real conviene confirmar si el bundler de Supabase sigue los imports `../../../src/*.ts` fuera de `supabase/functions/`; si no, agregar un paso `deno bundle` previo al deploy (documentado en `supabase/functions/mcp/README.md`).

2026-12-23: el usuario confirma que probó `find_notes` y `create` en vivo contra el MCP remoto (OAuth) y ambas funcionan.
