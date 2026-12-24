# 07: Puente iOS + widget Repaso (iOS)

**What to build:** proyecto iOS de Capacitor con App Group, `WidgetBridge.setSummary` en Swift (escribe el Resumen de widget y recarga timelines) y widget Repaso en WidgetKit, small y medium, con el mismo contenido y estado stale que Android. Sin lógica de dominio en Swift.

**Antes de escribir código:** verificar qué capabilities permite la cuenta gratis de Apple (App Groups) y dejar el resultado anotado en el ADR 0029. Para dispositivo real se asume cuenta Apple Developer de pago.

**Blocked by:** 04

**Status:** wontfix

- [ ] Restricción de App Groups verificada y documentada.
- [ ] Mismo Resumen que Android (el JSON no cambia por plataforma).
- [ ] Widget Repaso small y medium, claro y oscuro; stale muestra "abrí la app".
- [ ] Humano, dispositivo real: la app actualiza el widget al cambiar datos y al volver a primer plano.

## Comments

2026-12-21: iOS sale del plan (ADR 0029). Se reabre cuando haya un iPhone en uso real.
