# 01: Profundizar el workspace de Notebook y las mutaciones de Note

**What to build:** Concentrar el renombrado de Notes, la creación de notas fantasma con sembrado inmediato de cache y el filtrado/navegación por teclado (`alt+j`/`alt+k`) dentro de seams profundos de Notes y Notebooks, de modo que editar o renombrar Notes desde el índice del Notebook sincronice el `Borrador de nota` sin remontar el editor, sin bypasses directos al `Store` ni a la cache de consultas, y sin mutar refs del padre desde efectos hijos.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Renombrar una Note desde el índice del Notebook actualiza el título en la Note abierta dentro del `Borrador de nota` usando el mecanismo de escritura externa (ADR 0015 / ADR 0021), sin remontar el editor ni depender de un contador `editorKey`. — MET src/notes/notes.api.ts:84-100, src/notes/notes.api.ts:173-181, src/notebooks/notebook.tsx:194
- [x] Empezar a escribir en un Notebook vacío crea la nota fantasma y la siembra en cache desde el módulo de Notes (ADR 0008), sin que la pantalla de Notebook importe el `Store` ni la cache de consultas directamente. — MET src/notes/notes.api.ts:105-140, src/notebooks/notebook.tsx:73-76
- [x] Ni la pantalla de Notebook ni el índice de notas importan el `Store` directamente; toda lectura/mutación de Note pasa por el módulo de Notes. — MET src/notebooks/notebook.tsx:1-31, src/notebooks/note-index.tsx:1-12, src/notes/notes.api.ts:31-33
- [x] El filtrado del índice y el recorrido por teclado con `alt+j`/`alt+k` sobre las notas visibles se resuelven desde un único seam de workspace, sin un ref `visibleIds` mutado desde un efecto hijo. — MET src/notebooks/notebook.tsx:62-70, src/notebooks/notebook.tsx:111-127, src/notebooks/note-index.tsx:35-58
- [x] Las sugerencias de campos (`area` y `source`) viven en el módulo de Notebooks y son consumidas tanto por el encabezado del Notebook como por la tarjeta de edición, con un test que verifica que ambas superficies coinciden. — MET src/notebooks/notebooks.api.ts:44-53, src/notebooks/notebook-header.tsx:41, src/notebooks/notebook-edit-card.tsx:27, src/notebooks/notebook-workspace.test.tsx:125-156
- [x] El módulo `PanelControls` de un solo llamador queda plegado dentro del chrome lateral de escritorio del Notebook sin cambiar el comportamiento de alternar índice o panel del Agente. — MET src/notebooks/notebook.tsx:252-298
- [x] Los tests de integración a través de `renderApp` y `localStore` cubren renombrado sobre la Note activa, creación de nota fantasma, filtrado con `alt+j`/`alt+k` y sugerencias de campos. — MET src/notebooks/notebook-workspace.test.tsx:44-156

## Comments

- Critique #1 y #9 aplicados: el renombre usa escritura parcial `store.save("notes", { id, title })` + evento dirigido `octa:note-title` (sin `rev++` ni `clearTimeout` de body); la nota fantasma usa `inFlight` + `latestTitle` y se preservó `notebook-create-note.test.tsx` (`SELECT_MS = 1000`).
