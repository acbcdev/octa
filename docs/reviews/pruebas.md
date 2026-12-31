# Pruebas

- [ ] **Las pruebas de Inversiones dependen del formato de fecha de ICU** — `src/investments/market.test.tsx:L96`, `src/investments/market.test.tsx:L101`, `src/investments/market.test.tsx:L121`, `src/investments/market.test.tsx:L157`
  **Por qué:** esperan el texto exacto de `toLocaleDateString("es-CO")` ("10 mar., 2:42 p.m."); otra versión de ICU escribe "p. m." con espacio fino y la prueba falla sin cambio de código.
  **Para qué:** pruebas estables entre máquinas y versiones de Bun/Node. Propuesta: comparar contra el mismo formateador (`format.ts`) o normalizar espacios.
