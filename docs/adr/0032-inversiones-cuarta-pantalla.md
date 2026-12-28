# ADR 0032 — Inversiones es una cuarta pantalla

**Status:** Accepted (2026-12-27). La pantalla de portafolio está construida.

`CONTEXT.md` y `docs/ui-principles.md` limitan la app a 3 pantallas (Hoy, Notebooks, Nota).
**Inversiones** reabre ese límite: tiene ruta propia, con una vista de portafolio y una de detalle
por **Activo**. El usuario ya invierte en varias plataformas y no tiene un lugar único donde ver qué
compró, cuándo y a qué precio. El límite sigue vigente para cualquier otra feature.

## Considered Options

- **Dialog**, como Hábitos y Ajustes: mantiene la regla, pero una tabla comparativa no entra bien y
  el detalle de un Activo necesita URL propia.
- **Notebook por empresa:** reusa todo, pero el análisis que busca el usuario son métricas
  comparables, no texto.
