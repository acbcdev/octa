# `supabase/functions/mcp`

Edge Function (Deno 2) que expone el servidor **MCP remoto** (Streamable HTTP stateless) de octa,
autenticado con el OAuth 2.1 Server de Supabase Auth y aislado exclusivamente por RLS.

## Arquitectura

- **Reuso directo de `src/agent/tools.ts`:** [`deno.json`](./deno.json) mapea los aliases `@/*`
  del grafo de las 8 `agentTools` (y de `src/investments/`) hacia `../../../src/*.ts` sin duplicar lógica ni schemas. El
  helper puro `dayKey` se extrajo a `src/core/lib/day-key.ts` para evitar el import de `react` en
  `day.ts`. `deno.json` incluye `"lib": ["deno.window", "dom"]` porque `tiptap-markdown.ts`
  referencia `document` dentro de `downloadMarkdown()` (nunca invocada por las tools).
- **`delete`:** soft delete de notebook, nota o hábito. Requiere la migración `0017_oauth_soft_delete.sql`.
- **`import_operations`:** sólo existe en este servidor (el Agente del browser no propone
  Inversiones). Las reglas están en `src/investments/import.ts`; la escritura es la función SQL
  `import_operations`, que corre con los permisos del caller. Requiere las migraciones
  `0018_investments.sql` y `0019_import_operations.sql`. La TRM sale de
  datos.gov.co y, si falla, de trm-colombia.vercel.app (`src/investments/trm.ts`).
- **`list_note_versions` y `restore_note_version`:** sólo existen en este servidor. Requieren la
  migración `0021_note_versions.sql`, que además es la que guarda las versiones.
- **`get_portfolio` y `get_company`:** leen Inversiones; sólo existen en este servidor y están en
  `src/investments/investments.tools.ts`. Requieren la migración `0018_investments.sql`. La TRM
  se lee en cada llamada; si fallan las dos fuentes, dice "sin dato". Los términos de Alpaca prohíben poner sus datos en un servidor MCP: de una acción
  no salen precio, cierres, valor, ganancia sin vender, Valor razonable ni Margen de seguridad. Un test
  compara la salida con distintos precios y cierres.
- **Sin `service_role`:** la función usa únicamente la anon/publishable key y el Bearer JWT del
  caller: valida con `auth.getUser(jwt)` y ejecuta toda lectura/escritura con
  `Authorization: Bearer <jwt>` para que RLS aplique en cada query.
- **Discovery RFC 9728:** responde `GET` en:
  - `/.well-known/oauth-protected-resource`
  - `/mcp/.well-known/oauth-protected-resource`
  - `/functions/v1/mcp/.well-known/oauth-protected-resource`
  con `{ resource, authorization_servers: ["<SUPABASE_URL>/auth/v1"], bearer_methods_supported: ["header"] }`.
  Si falta el token o es inválido, responde `401` con
  `WWW-Authenticate: Bearer resource_metadata="<resource>/.well-known/oauth-protected-resource"`.
- **Confirmación antes de escribir:** `initialize` devuelve `instructions` que exigen pedir
  confirmación explícita con los datos exactos antes de `create`, `update`, `delete`, `log_habit_day`
  `import_operations` o `restore_note_version` (y llamar a `read_note` antes de `update` de una nota). Las descripciones de
  las 6 tools de escritura repiten la misma regla.
- **Validación estricta (`validation.ts`):** antes de abrir sesión de DB se validan `entity`,
  claves permitidas/requeridas, strings no vacíos (`title`, `name`, `id`, `notebook_id`,
  `habit_id`), `day` (`YYYY-MM-DD` real), `amount`/`target` (finito `>= 0`), `limit` (entero
  `>= 1`), `offset` (entero `>= 0`) y enums derivados de los schemas de dominio. Las listas de objetos
  (`operations`) se validan fila por fila y el error dice cuál falló.
  - Nota sobre `find_notes.query`: siguiendo el contrato de `notes.tools.ts` (ticket 01), omitirlo
    o pasarlo vacío/espacios activa el modo listado; pasar un tipo distinto de string se rechaza.
- **`view.pending()`:** devuelve un `Set` vacío (sin borradores server-side en v1).

## Verificación local

```bash
pnpm check:mcp
```

Equivale a:

```bash
deno check --config supabase/functions/mcp/deno.json supabase/functions/mcp/index.ts
deno test --config supabase/functions/mcp/deno.json supabase/functions/mcp/mcp.test.ts
```

## Deploy

El gateway debe dejar pasar requests sin JWT para que discovery RFC 9728, `OPTIONS` CORS y la
respuesta `401` con `WWW-Authenticate` lleguen a la función (también configurado en
`supabase/config.toml` con `[functions.mcp] verify_jwt = false`):

```bash
supabase functions deploy mcp --no-verify-jwt
```

> Nota: al hacer el primer deploy contra el proyecto vinculado, verificar que el bundler de
> `supabase functions deploy` (o `--use-api`) incluya los imports relativos `../../../src/*.ts`
> declarados en `deno.json`. Si el bundler remoto no sigue rutas fuera de `supabase/functions/`,
> agregar un paso de bundle previo (p. ej. `deno bundle`) antes del deploy.

Variables de entorno opcionales:
- `MCP_RESOURCE_URL`: URL pública canónica del recurso si corre detrás de dominio custom o proxy.
