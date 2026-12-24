# 05: Extraer el módulo de persistencia del editor de Skill fuera del JSX

**What to build:** Sacar la cola serializada de guardado, el seguimiento de ids de cliente, la traducción de errores de persistencia, la invalidación de cache y las transiciones de override/restauración de fábrica de Skills (ADR 0028) fuera del JSX de configuración hacia un módulo profundo `useSkillEditor` sobre el seam `Store.skills`, limpiando el doble enganche de `focusPrompt`, la prop muerta `leading` y la detección duplicada de `Escape`.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Toda la persistencia del editor de Skills (cola serializada de guardados concurrentes, mapa de ids de cliente al crear, invalidación de cache, manejo de errores y transiciones builtin/override/restaurar) vive en `useSkillEditor` preservando exactamente el contrato `Store.skills.save(): Promise<SkillRow>` de ADR 0028. — MET src/agent/use-skill-editor.ts:30-139, src/agent/use-skills.ts:9-15
- [x] La pantalla de configuración de Skills, la nota de Skill y el índice de Skills quedan como presentación delgada sobre ese controlador; se elimina la prop muerta `leading` y el micro-módulo redundante `focusPrompt` queda aplicado una sola vez. — MET src/agent/skills-settings.tsx:15-90, src/agent/skill-note.tsx:21-33, src/agent/skill-note.tsx:70-177
- [x] El manejo de `Escape` dentro del editor de Skills reutiliza la lógica estándar de overlays abiertos sin duplicar selectores DOM de popovers/menús. — MET src/core/lib/hooks/use-safe-hotkeys.ts:8, src/core/lib/hooks/use-safe-hotkeys.ts:22-24, src/agent/skills-settings.tsx:22-30, src/agent/skills-settings.test.tsx:113-155
- [x] Los tests ejercitan `useSkillEditor` directamente contra `localStore` y contra un adapter fake de `Store.skills` (sin necesidad de montar toda la pantalla de Ajustes) cubriendo guardados serializados concurrentes, asignación de id, override de Skill integrado, restauración a fábrica y reporte visible de errores. — MET src/agent/use-skill-editor.test.tsx:41-285, src/agent/skills-settings.test.tsx:157-194

## Comments

- Critique #3, #4 y #13 aplicados: helper `isFloatingMenuOpen()` sin `[role="dialog"]` testeado dentro de un `<Dialog>` real; `leading` y eyebrow fallback retirados con `justify-end`; estado `saveErrors` por clave (limpia `"guardando…"`), `crypto.randomUUID()` para claves nuevas e inyección opcional `skillsStore`. Merge en `feat/architecture-review-4`: `c06d09b`.
