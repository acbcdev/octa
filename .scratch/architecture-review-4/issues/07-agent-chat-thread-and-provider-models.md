# 07: Colapsar el hilo de Chat del Agente y el filtro de modelos de Proveedor

**What to build:** Consolidar el renderizado de turnos del `Chat` del `Agente` y sus seis módulos hoja de un solo llamador en un módulo cohesivo de hilo de Chat preservando el seam lazy de ADR 0027, e incorporar el helper de filtrado dentro del selector de modelos del `Proveedor` para cubrir con tests su comportamiento real de interacción por teclado y creación de modelos manuales.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] El renderizado de turnos del Chat (`Thread`, `TurnFeedback`, `LiveResponse`, `UndoTurn`) y sus seis hojas de un solo llamador (`describe-error`, `tool-results`, `user-message`, `error-line`, `reasoning-block`, `tool-block`) quedan consolidados en un único módulo de hilo de Chat, eliminando los seis archivos superficiales. — MET src/agent/chat-thread.tsx:39-466
- [x] El panel del Agente queda enfocado en la orquestación de sesión y superficie y mantiene intacto el seam de carga diferida de ADR 0027. — MET src/agent/agent-panel.tsx:36, src/agent/agent-panel.tsx:320, src/agent/agent-panel.tsx:367, src/agent/agent-sidebar.tsx:16-23
- [x] El archivo auxiliar de filtrado de modelos de un solo llamador queda incorporado dentro del módulo selector de modelos del `Proveedor`. — MET src/agent/provider-models.tsx:9-39
- [x] Los tests cubren el hilo de Chat consolidado y ejercitan `ProviderModels` a través de su interfaz pública verificando filtrado, navegación con flechas del teclado, selección masiva indeterminada y alta de un identificador de modelo personalizado con `Enter`. — MET src/agent/chat-thread.test.tsx:28-206, src/agent/provider-models.test.tsx:37-182

## Comments

- Critique #14 aplicado: tests de `ProviderModels` cubren creación de ID personalizado con `Enter` cuando `shown.length === 0`, y se retiraron los tests unitarios de hojas eliminadas (`error-line`, `reasoning-block`, `tool-block`, `filter-models`). Merge en `feat/architecture-review-4`: `51170e9`.
