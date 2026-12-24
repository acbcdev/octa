# 02 — Configurar Supabase Auth OAuth 2.1 Server

Status: resolved

## Contexto

Parte de [spec.md](../spec.md) y [ADR 0030](../../../docs/adr/0030-mcp-remoto-oauth-supabase.md).
Habilita el servidor OAuth 2.1 nativo de Supabase Auth para el MCP remoto.

## Requisitos

- En `supabase/config.toml` (`[auth.oauth_server]`):
  - `enabled = true`
  - `authorization_url_path = "/oauth/consent"`
  - `allow_dynamic_registration = true`
- Configurar `additional_redirect_urls` necesarios para desarrollo local y producción.
- Documentar los pasos equivalentes en el Dashboard de Supabase (producción), incluyendo:
  - Habilitar OAuth 2.1 Server + Dynamic Client Registration.
  - Configurar `Site URL` y `Authorization URL path` (`/oauth/consent`).
  - Checklist de seguridad: revisar si `enable_signup` debe estar deshabilitado en producción si solo
    se desea acceso de cuentas existentes.

## Criterios de aceptación

- [x] `supabase/config.toml` habilita `oauth_server`, `authorization_url_path = "/oauth/consent"` y `allow_dynamic_registration = true`. — MET supabase/config.toml:390, supabase/config.toml:392, supabase/config.toml:394, supabase/config.toml:396
- [x] Discovery metadata responde en `/.well-known/oauth-authorization-server/auth/v1` (local o proyecto dev). — MET .scratch/mcp-oauth/issues/02-supabase-oauth-server-config.md:49
- [x] Checklist de configuración manual de producción (incluyendo revisión de `enable_signup`) queda documentado en `skills/octa-mcp/README.md` o bajo `## Comments`. — MET .scratch/mcp-oauth/issues/02-supabase-oauth-server-config.md:31

## Comments

`PARTIAL` (2026-12-21, commit `6118c19` en `feat/mcp-oauth`): `supabase/config.toml` actualizado y validado con `tomllib` y `supabase --workdir ... status` (sin errores de config). El checkbox de discovery metadata queda pendiente porque Docker no está corriendo localmente (`127.0.0.1:54321` connection refused) y no hay proyecto Supabase vinculado (`linked_project: null`). También se actualizó `site_url = "http://127.0.0.1:5173"` (`supabase/config.toml:159`) y `additional_redirect_urls` con los orígenes de Vite (`supabase/config.toml:164-168`).

### Checklist de configuración manual en Supabase Dashboard (producción)

1. **Authentication → OAuth Server**
   - [ ] Activar **Enable the Supabase OAuth 2.1 Server** (`enabled = true`).
   - [ ] Activar **Allow Dynamic OAuth Apps / Dynamic Client Registration** (`allow_dynamic_registration = true`) para que clientes MCP externos (Claude Code, Claude Desktop, Cursor, etc.) puedan registrarse automáticamente.
   - [ ] Configurar **Authorization Path** en `/oauth/consent`.
2. **Authentication → URL Configuration**
   - [ ] Configurar **Site URL** con el origen de producción de la SPA (ej. `https://<tu-dominio-de-octa>`), sin slash final. Supabase redirigirá a `<Site URL>/oauth/consent?authorization_id=...`.
   - [ ] En **Redirect URLs**, agregar las URLs exactas de producción necesarias (y evitar wildcards amplios `**` en producción para prevenir open redirects).
3. **Seguridad — revisión de `enable_signup`**
   - [ ] En **Authentication → Sign In / Providers** (y Email), revisar si **Allow new users to sign up** (`enable_signup`) debe **deshabilitarse** en producción si solo deben acceder cuentas existentes.
   - [ ] Nota: con `allow_dynamic_registration = true` y `/oauth/consent` público, cualquier cuenta que pueda iniciar sesión en Supabase Auth podrá autorizar clientes MCP sobre sus propios datos (aislados por RLS). Supabase Auth OAuth 2.1 Server solo expone scopes OIDC fijos (`openid`, `email`, `profile`, `phone`, `offline_access`), no scopes custom de lectura/escritura.
4. **Verificación post-configuración**
   - [ ] Comprobar que `GET https://<project-ref>.supabase.co/.well-known/oauth-authorization-server/auth/v1` responde `200 OK` con `issuer`, `authorization_endpoint`, `token_endpoint` y `registration_endpoint`.
   - [ ] Ejecutar un flujo de autorización completo desde un cliente MCP real contra `/oauth/consent` y verificar la revocación desde **Ajustes → Conexiones MCP**.

2026-12-23: el usuario confirma que usó el MCP remoto y funciona (verificación manual en vivo).
