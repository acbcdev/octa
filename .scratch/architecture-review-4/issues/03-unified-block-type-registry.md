# 03: Unificar el registro de tipos de bloque del Editor

**What to build:** Reemplazar las tres listas paralelas de tipos de bloque y el cuarto mapa de etiquetas repartidos entre `Bubble de formato`, `Handle de bloque` (escritorio y táctil) y `Menú slash` por un único registro canónico de bloques y etiquetas en español, resolviendo la deriva existente y garantizando que las tres superficies coincidan.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Existe un único registro canónico de tipos de bloque que centraliza identificador, etiqueta en español, palabras clave, ícono, estado activo, guarda `can` y comando de conversión, y del cual se deriva `blockLabel` (eliminando el cuarto mapa duplicado). — MET src/core/components/blocks/block-types.ts:136, src/core/components/blocks/block-types.ts:284, src/core/components/desplegable.ts:22
- [x] `Bubble de formato`, `Handle de bloque` (menú de escritorio, barra y sheet táctil) y `Menú slash` proyectan sus conversiones desde ese registro único. — MET src/core/components/bubble-menu.tsx:69, src/core/components/blocks/block-menu.tsx:36, src/core/components/blocks/block-touch-ui.tsx:50, src/core/components/blocks/block-touch-ui.tsx:132, src/core/components/slash-menu.tsx:34
- [x] `Lista numerada`, `Desplegable` y `Callout` están disponibles y consistentes con el vocabulario de `CONTEXT.md` (sin etiquetas mezcladas como `"Párrafo"` vs `"Texto normal"` o `"Heading 1"` vs `"Encabezado 1"`). — MET src/core/components/blocks/block-types.ts:136-260, CONTEXT.md:104
- [x] `Menú slash` conserva sus ítems de solo inserción (divisor, tabla, imagen) y el borrado del rango `/...`, y `Bubble de formato` conserva su manejo especial de ecuación inline sobre texto seleccionado. — MET src/core/components/slash-menu.tsx:35-106, src/core/components/bubble-menu.tsx:78-96, src/core/components/blocks/block-menu.tsx:48-74
- [x] Un test dedicado sobre una instancia real de Tiptap verifica la paridad de etiquetas y conversiones entre `Bubble de formato`, `Handle de bloque` y `Menú slash` (incluyendo `Lista numerada`, `Desplegable` y `Callout`). — MET src/core/components/blocks/block-types.test.tsx:58-466

## Comments

- Critique #2 y hallazgos de code-review aplicados: `can(editor, target)`, `unwrapWrappers` compartido vía `applyCallout`, `deleteRange` en transacción única (undo en un paso) y reconciliación de `CONTEXT.md`. Merges en `feat/architecture-review-4`: `c68ca8b` y `c858056`.
