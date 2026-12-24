# 05: Deep links de widgets en raíz de App (cold start, warm start sin sesión y cierre de overlays)

**What to build:** el manejo de deep links provenientes de los widgets nativos (tanto la ruta pendiente en cold start como el evento de navegación en warm start, incluso si llegan mientras se resuelve la sesión inicial) se eleva al límite raíz de la aplicación. Si no hay sesión activa, la app redirige a Login preservando el destino (`?next=<ruta>`) para aterrizar directo en ese **Notebook** tras ingresar el código OTP en un solo salto sin flash de **Hoy**. Si ya hay sesión activa, cierra cualquier overlay abierto y navega directo a la ruta solicitada sin recargar la sesión.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] Tanto el consumo de ruta pendiente en cold start como el listener de navegación nativa en warm start operan por encima del gate de autenticación y no descartan eventos recibidos mientras `loading` está activo. — MET src/app.tsx:74-116, src/core/widget/sync.tsx:1-39
- [x] Test: sin sesión activa, un deep link en warm start redirige a `/login?next=<ruta>` preservando la ruta solicitada. — MET src/app.deep-links.test.tsx:52-104
- [x] Test: sin sesión activa, una ruta pendiente en cold start redirige a `/login?next=<ruta>` y tras iniciar sesión aterriza directo en ese destino sin pasar por **Hoy**. — MET src/app.deep-links.test.tsx:106-143
- [x] Test: con sesión activa, un deep link en warm start o cold start navega directamente a la ruta solicitada y cierra cualquier overlay abierto para que el destino quede visible al instante. — MET src/app.deep-links.test.tsx:145-192
- [x] Test: en web no se registra ni dispara consumo de rutas nativas; rutas inválidas (que no empiezan con `/`) se ignoran de forma segura. — MET src/app.deep-links.test.tsx:194-235
- [ ] Verificación en dispositivo real (Galaxy A37 5G): tocar un tile del widget de **Notebooks** en cold start y en warm start (con sesión activa y deslogueado) aterriza en el notebook correspondiente.

## Comments

- `PARTIAL` — Todos los checkboxes de código y tests están `MET` (`pnpm vitest run` verde). Queda pendiente únicamente la verificación en dispositivo real (Galaxy A37 5G). Ticket permanece abierto.
