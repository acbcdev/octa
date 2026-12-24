# 02: Consolidar imágenes del Editor y lightbox en un módulo profundo

**What to build:** Consolidar el nodo redimensionable de imagen, la subida con feedback de error y el lightbox autocontenido del Editor dentro de un único módulo profundo de imágenes con tres símbolos públicos (`EditorImage`, `ImageLightbox` sobre el seam `{ editor, host }` y `uploadNoteImageWithToast`), retirando el estado, los refs y el click listener duplicado que hoy fugan al módulo principal del Editor.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] El módulo principal del Editor ya no mantiene estado local, refs ni callbacks del lightbox ni define el nodo de imagen inline; monta `EditorImage` y `<ImageLightbox editor={editor} host={host} />` con el mismo seam que el resto de overlays del Editor. — MET src/core/components/editor.tsx:23, src/core/components/editor.tsx:81, src/core/components/editor.tsx:351, src/core/components/images/index.ts:1-3
- [x] Hacer click en una imagen del Editor abre el lightbox a través de un único listener delegado sobre `host` (sin listener duplicado entre `handleClickOn` y DOM), permitiendo navegar entre imágenes, hacer zoom, copiar y descargar. — MET src/core/components/images/image-lightbox.tsx:265-286, src/core/components/editor.tsx:269-280, src/core/components/images/editor-images.test.tsx:108-331
- [x] Presionar `Escape` con el lightbox abierto cierra únicamente el lightbox y respeta la cadena explícita de precedencia de `Escape` del Editor sin afectar otros overlays ni el foco fuera de orden. — MET src/core/components/editor.tsx:298-311, src/core/components/editor-escape.test.tsx:74-101, src/core/components/images/editor-images.test.tsx:333-363
- [x] Redimensionar una imagen arrastrando su manija conserva las dimensiones en el documento de la Note con el mismo comportamiento previo. — MET src/core/components/images/editor-image.tsx:21-63, src/core/components/images/editor-image.tsx:230-247, src/core/components/images/editor-image.tsx:292-328, src/core/components/images/editor-images.test.tsx:409-499
- [x] Pegar una imagen en el Editor o insertarla desde el `Menú slash` comparte `uploadNoteImageWithToast` desde el módulo consolidado de imágenes. — MET src/core/components/editor.tsx:23, src/core/components/editor.tsx:160, src/core/components/slash-menu.tsx:8, src/core/components/slash-menu.tsx:168, src/core/components/images/upload-note-image.ts:7-17
- [x] Existen tests directos sobre `uploadNoteImageWithToast` contra un adapter de `Store` cubriendo éxito y manejo de error con toast, además de tests sobre `Editor` real para apertura única del lightbox y precedencia de `Escape`. — MET src/core/components/images/upload-note-image.test.ts:16-59, src/core/components/images/editor-images.test.tsx:108-120, src/core/components/images/editor-images.test.tsx:333-363, src/core/components/editor-escape.test.tsx:74-101

## Comments

- Critique #11 aplicado: 3 exports públicos (`EditorImage`, `ImageLightbox`, `uploadNoteImageWithToast`), check stateless `[data-slot="lightbox-content"][data-state="open"]` para precedencia de `Escape`, inyección opcional de `imageStore` en `uploadNoteImageWithToast`, y retiro de los 4 tests unitarios de símbolos privatizados. Merge en `feat/architecture-review-4`: `91e1d89`.
