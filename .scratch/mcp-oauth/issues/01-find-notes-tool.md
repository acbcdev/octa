# 01 — Fusionar `list_notes` y `search_notes` en `find_notes`

Status: resolved

## Contexto

Parte de [spec.md](../spec.md). `list_notes` y `search_notes` comparten parámetros (`notebook_id`,
`limit`, `offset`) y formato de salida (`<nota ... />`). Consolidarlas deja `agentTools` en
**7 tools** (4 lectura + 3 escritura), más limpias tanto para el chat interno como para el MCP remoto.

## Requisitos

- Reemplazar `list_notes` y `search_notes` en `src/notes/notes.tools.ts` por `find_notes` con args
  `{ query?: string, notebook_id?: string, limit?: number, offset?: number }`.
- Sin `query` (o vacío tras `trim()`): comportamiento idéntico al actual `list_notes` (títulos en
  orden del notebook, paginable, cabecera `Notas: N`).
- Con `query`: comportamiento idéntico al actual `search_notes` (título y cuerpo, fragmento,
  `BODY_SCAN`, paginable, cabecera `Coincidencias: N`).
- Actualizar referencias en prompts/tests/docs donde se mencione `list_notes` o `search_notes`.

## Criterios de aceptación

- [x] `agentTools` expone exactamente 7 tools: `get_overview`, `find_notes`, `read_note`, `get_habits`, `create`, `update`, `log_habit_day`. — MET src/notes/notes.tools.ts:56, src/notes/notes.tools.test.ts:55-69
- [x] `find_notes` sin `query` (y con `query: "   "`) lista notas paginadas en orden del notebook sin leer cuerpos (`view.note`). — MET src/notes/notes.tools.ts:77-80, src/notes/notes.tools.test.ts:71-96
- [x] `find_notes` con `query` busca en título y cuerpo, incluye fragmento en hits de cuerpo y respeta `notebook_id`, `limit`, `offset` y `BODY_SCAN`. — MET src/notes/notes.tools.ts:81-100, src/notes/notes.tools.test.ts:98-150
- [x] `find_notes` marca `pendiente="si"` cuando el id está en `view.pending()`. — MET src/notes/notes.tools.ts:79, src/notes/notes.tools.ts:100, src/notes/notes.tools.test.ts:152-172
- [x] Tests existentes de agente/tools actualizados y en verde; `pnpm typecheck`, `pnpm lint` y `pnpm test` pasan. — MET src/agent/agent-chat.test.ts:134, src/agent/agent-chat.test.ts:512, src/agent/agent-chat.test.ts:529-530
