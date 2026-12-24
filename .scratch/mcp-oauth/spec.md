# Spec: MCP remoto con OAuth 2.1 de Supabase + Agent Skill externo

## Estado

Spec cerrado tras `/grill-with-docs` (2026-12-20). ADR asociado:
[docs/adr/0030-mcp-remoto-oauth-supabase.md](../../docs/adr/0030-mcp-remoto-oauth-supabase.md).

## Problema

Hoy el MCP vive en `scripts/mcp.ts` (`stdio` local):
- Exige `SUPABASE_SERVICE_ROLE_KEY` en `.env` local.
- Toma ciegamente `users.users[0]` al listar usuarios (sin login real).
- No corre en remoto ni sigue el flujo OAuth 2.1 estándar de los clientes MCP modernos.
- No pasa por `pnpm typecheck` (`tsconfig.app.json` solo incluye `src/`).
- No tiene validación de tipos/formatos en los args ni un `SKILL.md` propio que obligue a pedir
  confirmación antes de escribir.

## Objetivo

Exponer octa como un **MCP remoto** (Streamable HTTP) con login externo OAuth 2.1 de Supabase,
gestión de clientes autorizados desde la app, 7 tools compartidas con el chat interno (4 lectura +
3 escritura, sin borrado), y un **Agent Skill externo** versionado bajo `skills/` en este repo.

## No-objetivos (v1)

- Cola de borradores/propuestas persistida en DB para escrituras del MCP.
- Control de concurrencia optimista (`updated_at`/etag) en `update` de notas.
- Scopes custom `notes:read` / `notes:write` (ver límite de Supabase abajo).
- Exponer MCP Prompts desde el servidor (en v1 los prompts/guías viven en `skills/octa-mcp/SKILL.md`).
- Tool de borrado (`delete` / `softDelete`).
- Cambios a la política de registro de usuarios (`enable_signup`) en Supabase Auth (queda como nota
  de revisión manual en producción).

## Arquitectura

1. **Authorization Server:** Supabase Auth OAuth 2.1 Server (`[auth.oauth_server]` en
   `supabase/config.toml`):
   - `enabled = true`
   - `authorization_url_path = "/oauth/consent"`
   - `allow_dynamic_registration = true`
   - Scopes soportados por Supabase: solo OIDC fijos (`openid`, `email`, `profile`, `phone`,
     `offline_access`). **No** existen scopes custom de permisos; el aislamiento lo garantiza RLS.
2. **Endpoint MCP remoto:** Supabase Edge Function `supabase/functions/mcp` (Deno 2, Streamable
   HTTP stateless):
   - Discovery RFC 9728 (`/.well-known/oauth-protected-resource`) apuntando al issuer de Supabase
     Auth (`https://<project-ref>.supabase.co/auth/v1`).
   - Request sin token Bearer válido → `401 Unauthorized` con cabecera
     `WWW-Authenticate: Bearer resource_metadata="<url-del-metadata>"`.
   - Con token válido: valida el JWT con Supabase Auth (`getUser(jwt)`) y crea un cliente Supabase
     con la anon key + header `Authorization: Bearer <jwt>` para que **todas** las queries pasen
     por RLS. **Nunca** usa `SUPABASE_SERVICE_ROLE_KEY`.
   - Reutiliza las mismas 7 `agentTools` (verificar en el ticket 05 si Deno importa directo de
     `../../src/` o requiere un bundle/build step en CI/deploy).
3. **Pantalla `/oauth/consent`:** ruta fuera de `Shell` (como `/login`) en `src/app.tsx`:
   - Si no hay sesión, redirige a `/login?next=/oauth/consent?authorization_id=...` (`returnTo()`
     en `src/login/return-to.ts` ya preserva query params).
   - Con sesión, usa `supabase.auth.oauth.getAuthorizationDetails(authorizationId)`. Si ya estaba
     consentido y devuelve `{ redirect_url }`, redirige directo. Si requiere consentimiento,
     muestra cliente, `redirect_uri`, scopes solicitados y botones **Autorizar** / **Rechazar**
     (`approveAuthorization` / `denyAuthorization`).
   - Caso de error: `authorization_id` faltante/expirado/inválido muestra estado claro en español.
4. **Gestión en Ajustes → Conexiones MCP:** nueva página en el dialog `Settings`
   (`src/settings/settings.tsx`):
   - Lista clientes conectados vía `supabase.auth.oauth.listGrants()`.
   - Permite revocar cada cliente con confirmación inline vía `supabase.auth.oauth.revokeGrant({ clientId })`.
   - En modo local (sin Supabase), explica que solo está disponible con cuenta Supabase.
5. **Integraciones y skills externos bajo `skills/`:**
   - Todo complemento externo de conexión/uso vive bajo `skills/<integración>/` (tracked en git,
     separado de `.agents/skills/` que es gitignored y separado de la tabla `skills` de ADR 0028).
   - Para el MCP remoto: `skills/octa-mcp/SKILL.md` (+ `README.md` con la URL y setup por cliente).
   - Nota: confirmar si además se requiere una ruta web pública `/skills/*` en el frontend (no
     incluida en v1; hoy `/skills/*` refiere al prefijo de archivos en el repo).

## Catálogo de tools (7 tools, sin borrado)

Fuente única de verdad: `src/agent/tools.ts`, compartida por el chat interno y el MCP remoto.

### Lectura (`readOnlyHint: true`)
1. `get_overview` — Panorama: notebooks, notas huérfanas, cantidad de hábitos, repasos hoy.
2. `find_notes` — **Nueva fachada que fusiona `list_notes` + `search_notes`**:
   - Args: `{ query?: string, notebook_id?: string, limit?: number, offset?: number }`
   - Sin `query` (o vacío tras `trim()`): lista notas (solo títulos, en orden del notebook).
   - Con `query`: busca en título y cuerpo (con fragmento y tope `BODY_SCAN`).
   - Mismo formato `<nota ... />` y misma paginación `limit`/`offset`.
3. `read_note` — Lee una nota completa por `id` (título + cuerpo en Markdown).
4. `get_habits` — Lista hábitos con meta y progreso/racha de hoy.

### Escritura
5. `create` (`risk: "safe"`, `destructiveHint: false`) — Crea `notebook`, `note` o `habit` según `entity`.
6. `update` (`risk: "unsafe"`, `destructiveHint: true`) — Edita `notebook`, `note` o `habit` según `entity`. En `note`, `content` reemplaza el cuerpo entero.
7. `log_habit_day` (`risk: "safe"`, `destructiveHint: false`) — Registra el total acumulado (`amount`) de un hábito en un día (`YYYY-MM-DD`, default hoy).

## Salvaguardas

1. **Sin `service_role`:** ni en la Edge Function ni en la máquina del usuario una vez retirado `scripts/mcp.ts`.
2. **RLS obligatorio:** cada llamada de DB corre con el Bearer JWT del caller.
3. **Confirmación explícita antes de escribir (doble capa):**
   - El servidor MCP expone en `instructions` (`initialize`) y en las descripciones de `create`, `update` y `log_habit_day` que el agente **debe pedir confirmación al usuario** mostrando los datos exactos (y en `update` de `note`, leer primero con `read_note`) antes de ejecutar la escritura.
   - `skills/octa-mcp/SKILL.md` repite y detalla esa misma regla de confirmación obligatoria.
4. **Validación estricta de argumentos en runtime:**
   - Además de `entity`, campos permitidos y requeridos, validar **tipos y formatos**:
     - `query`, `title`, `name`, `id`, `notebook_id`, `habit_id`: string no vacío cuando se proveen.
     - `day`: formato estricto `YYYY-MM-DD` (fecha calendario válida).
     - `amount`: número finito `>= 0` (rechazar `NaN`, `Infinity`, strings, negativos).
     - `limit` / `offset`: números finitos si se proveen.
     - Enums (`status`, `kind`, `metric`, `period`): validar contra el enum declarado en el schema.
5. **Defensa prompt injection:** se conserva `asData()` (`<nota>`, `<notebook>`, `<habito>`) en todas las salidas de lectura.
6. **Seguridad en producción (manual):** al activar `allow_dynamic_registration = true` y `/oauth/consent`, revisar en el dashboard de Supabase si `enable_signup` debe estar cerrado cuando solo se desea acceso de cuentas existentes.
7. **Verificación estática:** el código del MCP remoto y de `src/` debe pasar typecheck/lint/tests (sin dejar el server MCP fuera del chequeo como pasaba con `scripts/mcp.ts`).

## Retiro de `scripts/mcp.ts`

Una vez desplegado y probado el MCP remoto con un cliente real:
- Eliminar `scripts/mcp.ts`.
- Limpiar referencias a `SUPABASE_SERVICE_ROLE_KEY` en `.env.example` / docs si solo existían para ese script.

## Tickets

1. [01-find-notes-tool.md](issues/01-find-notes-tool.md) — Fusionar `list_notes` + `search_notes` en `find_notes` (7 tools).
2. [02-supabase-oauth-server-config.md](issues/02-supabase-oauth-server-config.md) — Configurar `[auth.oauth_server]` + DCR en Supabase.
3. [03-oauth-consent-route.md](issues/03-oauth-consent-route.md) — Pantalla `/oauth/consent` en la app React.
4. [04-settings-mcp-connections.md](issues/04-settings-mcp-connections.md) — Sección Conexiones MCP en Ajustes (`listGrants` / `revokeGrant`).
5. [05-remote-mcp-edge-function.md](issues/05-remote-mcp-edge-function.md) — Edge Function `supabase/functions/mcp` con OAuth/RFC 9728, RLS y validación estricta.
6. [06-external-skill-and-retire-stdio.md](issues/06-external-skill-and-retire-stdio.md) — Crear `skills/octa-mcp/SKILL.md` + README y retirar `scripts/mcp.ts`.
