# ADR 0030 — MCP remoto en Supabase Edge Function con OAuth 2.1 nativo

**Status:** Accepted (2026-12-20). Excepción puntual a [ADR 0027](0027-agente-byok-en-el-cliente.md):
el **Agente** BYOK del browser sigue 100% client-side y el Worker de Cloudflare sigue siendo solo
assets; **solo** el **MCP remoto** agrega superficie server-side. Enmendado por
[ADR 0033](0033-edge-function-market.md): la función `market` es la segunda.

Los clientes MCP externos (Claude Code, Claude Desktop, Cursor, etc.) necesitan un endpoint HTTP
remoto con login estándar OAuth 2.1 — sin `SUPABASE_SERVICE_ROLE_KEY` ni scripts `stdio` en la
máquina del usuario. Por eso el MCP remoto corre como **Supabase Edge Function**
(`supabase/functions/mcp`, Deno 2) autenticado por el **OAuth 2.1 Server nativo de Supabase Auth**
(`[auth.oauth_server]`, Dynamic Client Registration, `/oauth/consent` en la SPA y discovery RFC 9728).
Cada request valida el Bearer JWT del usuario y ejecuta las consultas con **ese** JWT bajo las
mismas policies RLS; la función nunca usa `service_role`.

## Considered Options

- **Cloudflare Worker** (junto a `wrangler.jsonc`): mantiene bundling Node/pnpm, pero convierte un
  deploy de assets estáticos en Worker con código y secretos y parte la infra entre Cloudflare y
  Supabase.
- **`stdio` local con login en browser (loopback)**: elimina `service_role` local, pero obliga a
  instalar y correr un proceso en cada máquina y no funciona con clientes MCP remotos.
- **OAuth 2.1 server propio**: reinventa PKCE, DCR, tokens, consentimiento y revocación que
  Supabase Auth ya trae nativamente (`supabase.auth.oauth.*`).
- **Cola de borradores persistida en DB para MCP**: replica el modelo de **Propuesta** del browser,
  pero agrega schema y UI antes de necesitarlo. En v1 la confirmación se exige vía instrucciones del
  MCP y del **Agent Skill externo** (`skills/octa-mcp/SKILL.md`), más validación estricta en server.

## Consecuencias

- **Sin scopes custom de permisos:** Supabase Auth OAuth 2.1 Server solo soporta scopes OIDC fijos
  (`openid`, `email`, `profile`, `phone`, `offline_access`), no `notes:read`/`notes:write`. El
  aislamiento es 100% RLS por usuario; no se puede distinguir solo-lectura vs escritura por scope
  OAuth en v1.
- **Límites por `client_id` en RLS (`0016_oauth_client_limits.sql`, `0017_oauth_soft_delete.sql`):** el token OAuth sirve contra
  PostgREST y Storage directo, no solo contra las tools. Policies `restrictive` sobre el claim
  `client_id` le niegan el hard delete, escribir `read_log` y tocar `skills` o Storage. Una
  tabla nueva necesita su propia policy si el cliente externo no debe alcanzarla.
- **8 tools compartidas:** `list_notes` y `search_notes` se consolidan en `find_notes` (`query?`
  opcional), dejando 4 de lectura + 4 de escritura (`create`, `update`, `delete`,
  `log_habit_day`). `delete` (2026-12-21, revierte el "sin borrado" de v1) es soft delete (ADR 0002).
- **Versiones de nota** (2026-12-30): `list_note_versions` (lectura) y `restore_note_version`
  (`destructiveHint`, con confirmación) sólo existen en el MCP. `0021_note_versions.sql` guarda el
  cuerpo anterior cuando escribe un token con `client_id`; el cliente externo no puede insertar,
  editar ni borrar versiones, sólo desplazarlas escribiendo.
- **`import_operations` no se comparte** (2026-12-28): es una 9ª tool que sólo existe en el MCP,
  porque el **Agente** todavía no propone Inversiones. Escribe por una función SQL
  (`0019_import_operations.sql`) para que el lote entre entero o no entre.
- **Leer Inversiones tampoco** (2026-12-28): `get_portfolio` y `get_company` sólo existen en el MCP.
  Alpaca prohíbe poner sus datos en un servidor MCP (`.scratch/inversiones/issues/01-probar-alpaca.md`),
  así que de una acción no salen precio, cierres, valor, ganancia sin vender, Valor razonable ni Margen
  de seguridad; sí la etiqueta y cada condición de Graham como cumple o falla. Los splits ajustan las
  cantidades y las cifras por acción, pero no se listan. Falta que el usuario decida (otra fuente de
  precios o permiso de Alpaca).
- **Dos superficies de consentimiento/gestión:** `/oauth/consent` (puerta de auth externa, como
  `/login`, no una cuarta pantalla de uso diario) y una sección **Conexiones MCP** en Ajustes
  (`listGrants` / `revokeGrant`).
- **Vocabulario separado para skills externos:** los `SKILL.md` para clientes MCP viven bajo
  `skills/` (versionado en git, distinto de `.agents/skills/` gitignored) y no se confunden con
  los **Skill** del chat de la tabla `skills` ([ADR 0028](0028-skills-en-el-store.md)).
- **`scripts/mcp.ts` se retira** una vez desplegado y verificado el MCP remoto, eliminando la
  dependencia de `SUPABASE_SERVICE_ROLE_KEY` local.
