# `skills/octa-mcp`

Documentación de conexión y **Agent Skill externo** (`SKILL.md`) para usar el servidor **MCP
remoto** de octa desde clientes externos (Claude Code, Claude Desktop, Cursor, etc.).

Esta carpeta está versionada en git bajo `skills/`, separada de `.agents/skills/` (gitignored) y de
los **Skill** internos del chat de octa (ADR 0028).

## Endpoint remoto y OAuth 2.1

- **URL del MCP remoto:** `https://octa.acbc.dev/mcp`
- **Transporte:** Streamable HTTP stateless sobre Supabase Edge Function (Deno 2).
- **Deploy:** `supabase functions deploy mcp --no-verify-jwt` (necesario para que el discovery
  RFC 9728, `OPTIONS` CORS y el `401` con `WWW-Authenticate` lleguen a la función).
  - En el primer deploy contra el proyecto vinculado, verificá que el bundler de
    `supabase functions deploy` (o `--use-api`) incluya los imports relativos `../../../src/*.ts`
    declarados en `supabase/functions/mcp/deno.json`. Si el bundler remoto no sigue rutas fuera de
    `supabase/functions/`, agregá un paso previo de bundle (p. ej. `deno bundle`) antes del deploy.
- **Discovery RFC 9728:** responde `GET` en `/.well-known/oauth-protected-resource` (y bajo
  `/mcp/.well-known/oauth-protected-resource` y
  `/functions/v1/mcp/.well-known/oauth-protected-resource`), apuntando al issuer
  `https://<project-ref>.supabase.co/auth/v1`.
  - `octa.acbc.dev/mcp` es un proxy del Worker (`worker/index.js`) hacia la Edge Function. Requiere
    `MCP_RESOURCE_URL=https://octa.acbc.dev/mcp` en los secrets de Supabase, definido después de
    desplegar el Worker.
- **Flujo OAuth 2.1:**
  1. Un request sin token Bearer válido recibe `401 Unauthorized` con
     `WWW-Authenticate: Bearer resource_metadata="<resource>/.well-known/oauth-protected-resource"`.
  2. El cliente MCP se registra vía Dynamic Client Registration (DCR) y abre
     `/oauth/consent?authorization_id=...` en la SPA de octa (si no hay sesión, redirige a
     `/login?next=...`).
  3. Al autorizar, la función valida cada JWT con `auth.getUser(jwt)` y consulta la DB con
     `Authorization: Bearer <jwt>`. **Nunca** usa `SUPABASE_SERVICE_ROLE_KEY`.
- **Scopes y aislamiento:** Supabase Auth OAuth 2.1 Server solo expone scopes OIDC fijos
  (`openid`, `email`, `profile`, `phone`, `offline_access`); no existen scopes custom de
  lectura/escritura en v1. El aislamiento por usuario lo garantiza 100% RLS, que además niega a
  los tokens OAuth el hard delete, escribir `read_log` y acceder a `skills` o Storage
  (`supabase/migrations/0016_oauth_client_limits.sql` y `0017_oauth_soft_delete.sql`; aplicalas antes de conectar clientes).
    La Importación de Operaciones necesita además `0018_investments.sql` y `0019_import_operations.sql`;
    la lectura de Inversiones, `0018_investments.sql`; las versiones de nota, `0021_note_versions.sql`.
- **Revocar acceso:** desde **Ajustes → Conexiones MCP** en octa (`listGrants` / `revokeGrant`).

## Conectar clientes MCP

### Claude Code

```bash
claude mcp add --transport http octa https://octa.acbc.dev/mcp
```

Después ejecutá `/mcp` dentro de Claude Code para completar la autorización OAuth en el navegador
(`/oauth/consent`).

### Claude Desktop

- **Vía Connectors (recomendado):** Settings → Connectors → Add custom connector, pegá
  `https://octa.acbc.dev/mcp` y completá el login OAuth en el navegador.
- **Si tu versión solo acepta servidores locales en `claude_desktop_config.json`:** usá un puente
  Streamable HTTP → stdio (por ejemplo `pnpm dlx mcp-remote https://octa.acbc.dev/mcp`).

### Cursor

En `.cursor/mcp.json` (o Settings → MCP → Add new global MCP server):

```json
{
  "mcpServers": {
    "octa": {
      "url": "https://octa.acbc.dev/mcp"
    }
  }
}
```

Al conectar, Cursor lee el `401` / discovery RFC 9728 y abre el navegador para autorizar en
`/oauth/consent`.

## Instalar y usar `SKILL.md`

[`SKILL.md`](./SKILL.md) resume las 13 tools (incluyendo `find_notes`, `get_portfolio` e
`import_operations`), los flujos seguros de edición, hábitos, análisis e importación, la regla obligatoria de confirmación antes de escribir y la defensa contra
prompt injection.

- **Claude Code:** copiá o enlazá esta carpeta a `~/.claude/skills/octa-mcp/` (global) o
  `.claude/skills/octa-mcp/` (solo en un proyecto).
- **Agentes compatibles con `.agents/skills/`:** copiá o enlazá `skills/octa-mcp/` a
  `~/.agents/skills/octa-mcp/` o `.agents/skills/octa-mcp/`.
- **Clientes sin carga automática de skills (p. ej. Claude Desktop):** adjuntá `skills/octa-mcp/SKILL.md`
  o copiá su contenido en las instrucciones del proyecto/chat.

## Checklist de configuración en producción (Supabase Dashboard)

1. **Authentication → OAuth Server**
   - [ ] Activar **Enable the Supabase OAuth 2.1 Server** (`enabled = true`).
   - [ ] Activar **Allow Dynamic OAuth Apps / Dynamic Client Registration** (`allow_dynamic_registration = true`) para que clientes MCP externos (Claude Code, Claude Desktop, Cursor, etc.) puedan registrarse automáticamente.
   - [ ] Configurar **Authorization Path** en `/oauth/consent`.
2. **Authentication → URL Configuration**
   - [ ] Configurar **Site URL** con el origen de producción de la SPA (ej. `https://<tu-dominio-de-octa>`), sin slash final. Supabase redirigirá a `<Site URL>/oauth/consent?authorization_id=...`.
   - [ ] En **Redirect URLs**, agregar las URLs exactas de producción necesarias (evitar wildcards amplios `**` en producción para prevenir open redirects).
3. **Seguridad — revisión de `enable_signup`**
   - [ ] En **Authentication → Sign In / Providers** (y Email), revisar si **Allow new users to sign up** (`enable_signup`) debe **deshabilitarse** en producción si solo deben acceder cuentas existentes.
   - [ ] Nota: con `allow_dynamic_registration = true` y `/oauth/consent` público, cualquier cuenta que pueda iniciar sesión en Supabase Auth podrá autorizar clientes MCP sobre sus propios datos (aislados por RLS; solo scopes OIDC fijos, sin scopes custom de lectura/escritura).
4. **Deploy y verificación post-configuración**
   - [ ] Desplegar `supabase functions deploy mcp --no-verify-jwt` (verificando el bundling de imports `../../../src/*.ts` desde `supabase/functions/mcp/deno.json`; si el bundler remoto falla con rutas fuera de `supabase/functions/`, agregar un paso previo con `deno bundle`).
   - [ ] Comprobar que `GET https://<project-ref>.supabase.co/.well-known/oauth-authorization-server/auth/v1` responde `200 OK` con `issuer`, `authorization_endpoint`, `token_endpoint` y `registration_endpoint`.
   - [ ] Comprobar que `GET https://octa.acbc.dev/mcp/.well-known/oauth-protected-resource` responde `200 OK` con `resource` y `authorization_servers`.
   - [ ] Comprobar que un request sin token a `POST https://octa.acbc.dev/mcp` responde `401` con `WWW-Authenticate: Bearer resource_metadata="..."`.
   - [ ] Ejecutar un flujo de autorización completo desde un cliente MCP real contra `/oauth/consent` y verificar la revocación desde **Ajustes → Conexiones MCP**.
