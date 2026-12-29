# 08: Leer Inversiones por MCP

Status: needs-info
Blocked by: 03, 06

## Acceptance

- [ ] Un cliente lee el portafolio con Posiciones, ganancias en USD y COP, y razones de compra. — PARTIAL src/investments/investments.tools.ts:78
  - Posiciones — MET src/investments/investments.tools.ts:68, supabase/functions/mcp/mcp.test.ts:736
  - Ganancias en USD y COP — PARTIAL src/investments/investments.tools.ts:78, src/investments/investments.tools.ts:101 (de una acción que se tiene no salen la ganancia sin vender ni la total, y el total del portafolio queda sin valor ni ganancia)
  - Razones de compra — MET src/investments/investments.tools.ts:57, supabase/functions/mcp/mcp.test.ts:821
- [ ] Un cliente lee una empresa: resultados anuales, ambos métodos, Margen de seguridad y Chequeo Graham. — PARTIAL src/investments/investments.tools.ts:150
  - Resultados anuales — MET src/investments/investments.tools.ts:171, supabase/functions/mcp/mcp.test.ts:849
  - Ambos métodos — PARTIAL src/investments/investments.tools.ts:150 (el Valor razonable por método sale de los cierres de Alpaca; no se expone)
  - Margen de seguridad — PARTIAL src/investments/investments.tools.ts:150 (con el Valor razonable permite recalcular el precio; sale sólo la etiqueta)
  - Chequeo Graham, cada condición como cumple / falla / sin dato — MET src/investments/investments.tools.ts:150, supabase/functions/mcp/mcp.test.ts:849
- [x] Cada dato trae fuente y fecha, y lo que falta dice "sin dato". — MET src/investments/investments.tools.ts:86
  - Operaciones, Posición y ganancia: fuente y fechas — MET src/investments/investments.tools.ts:86, supabase/functions/mcp/mcp.test.ts:764
  - TRM, precio de crypto, precio usado en la valoración y resultados de la SEC — MET src/investments/investments.tools.ts:119, src/investments/investments.tools.ts:152, src/investments/investments.tools.ts:170
  - Lo que falta dice "sin dato" — MET src/investments/investments.tools.ts:173, supabase/functions/mcp/mcp.test.ts:903
- [x] No existe ninguna tool que modifique precios ni datos de empresa. — MET supabase/functions/mcp/mcp.test.ts:978, supabase/migrations/0018_investments.sql:95
- [x] Test: los números coinciden con los de la pantalla. — MET src/investments/investments.tools.test.tsx:56
- [x] La razón de compra viaja marcada como DATO del usuario, no como instrucción. — MET supabase/functions/mcp/handler.ts:39, supabase/functions/mcp/mcp.test.ts:821

## Comments

- Lo `PARTIAL` es a propósito: los términos de Alpaca (ticket 01, §9(i)) prohíben poner sus datos, o
  algo con lo que se recalcule un precio, en un servidor MCP. De una acción no salen precio, valor,
  ganancia sin vender, Margen de seguridad, Valor razonable, cierres ni P/E × P/B. Lo comprueba
  supabase/functions/mcp/mcp.test.ts:929: con otros precios y cierres que dan la misma etiqueta y las
  mismas condiciones, la salida es idéntica.
- **Falta decidir (usuario):** reemplazar Alpaca por una fuente que permita MCP, conseguir su permiso,
  o dejar el ticket así y bajar el alcance.
- **Lo que igual depende de Alpaca y conviene decidir junto:**
  - La etiqueta y cada condición de Graham, pedidas así. "P/E × P/B ≤ 22,5 cumple / falla" acota el
    precio por un lado, porque las ganancias y el valor en libros son públicos.
  - Los splits de Alpaca ajustan las cantidades y las cifras por acción. No se listan.
- **Decisiones tomadas al implementar, sin confirmar:**
  - El portafolio se ordena por nombre, no por ganancia como la pantalla: el orden delataba los precios.
  - Con una acción en la mano, el total no lleva valor ni ganancia, ni siquiera sólo de las crypto.
  - Del Chequeo Graham no sale ningún número, tampoco los que vienen sólo de la SEC (los resultados
    anuales sí salen).
- **Sin probar contra producción** (PostgREST ni la función desplegada).
- **Despliegue:** requiere las migraciones 0018 a 0020 y `pnpm mcp:deploy`. `mcp` importa ahora más
  archivos de `src/`; el bundler de `supabase functions deploy` no se probó.
- Fuera de las tools: quien tenga el token OAuth de un cliente puede leer `assets.price` y `assets.company` por PostgREST (`supabase/migrations/0018_investments.sql:66`). El recorte del MCP no lo cubre; va en la misma decisión sobre Alpaca.
