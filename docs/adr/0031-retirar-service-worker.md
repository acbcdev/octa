# ADR 0031 — Retirar el service worker, conservar el manifest

**Status:** Accepted (2026-12-23). Enmienda la fila PWA de [ADR 0005](0005-frontend-stack.md).

La app es **online-only** (ADR 0004): sin red, el service worker abría un cascarón sin datos. A cambio
precacheaba ~7 MB, todos los chunks, y anulaba el code splitting. En Android las notificaciones y la
instalación las da el APK (ADR 0029).

Se retira en dos pasos:

1. `selfDestroying: true` en `VitePWA`: publica un `sw.js` que se desregistra y borra sus caches (2026-12-23).
2. Cuando los dispositivos en uso hayan abierto la app con el paso 1: quitar `vite-plugin-pwa` y dejar
   el manifest como archivo estático en `public/` (**completado** 2026-12-25).

Borrar el plugin directamente dejaría a los navegadores con el service worker viejo clavados en la
versión precacheada.

## Consecuencias

- El manifest sigue: la app se puede instalar en desktop con ícono y ventana propia.
- Chrome Android sin el APK no muestra la notificación del Cronómetro (exige service worker). Quedan
  el sonido y el toast.
- Una pestaña abierta durante un deploy puede pedir un chunk borrado: `vite:preloadError` avisa con un
  botón para recargar. No recarga solo, para no perder una nota a medio guardar.
- **Sin `Cache-Control: immutable` en `/assets/*`**: con `not_found_handling: single-page-application`,
  un chunk inexistente devuelve `index.html` con 200 y la regla de `_headers` también lo alcanza
  (verificado con `wrangler dev`). Ese HTML quedaría cacheado un año en la URL del chunk.
