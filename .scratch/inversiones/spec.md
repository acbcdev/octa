# Spec: Inversiones

**Status:** ready-for-agent

Vocabulario: `CONTEXT.md` (Inversiones, Activo, Operación, Posición, Importación, Tasa de compra,
Chequeo Graham, Valor razonable, Margen de seguridad). Pantalla nueva: ADR 0032.

## Problema

El usuario tiene acciones en XTB, crypto en Binance y va a empezar con ARQ. No sabe con precisión
cuándo compró ni a cuánto, y no ve en un solo lugar cuánto ganó. Compra dólares con pesos
colombianos, así que su resultado real depende también del dólar. Para decidir si una empresa está
cara, InvestingPro le da demasiados datos.

## Solución

- **Importar** Operaciones por el MCP remoto desde un archivo o screenshot del broker.
- **Ver** el portafolio en USD y COP, separando lo que vino del Activo y lo que vino del dólar.
- **Valorar** cada acción con una cuenta que se puede rehacer a mano, más el Chequeo Graham.
- **Analizar** con un LLM externo que lee esos datos estructurados por MCP.

## Alcance de la v1

Entran acciones de EE. UU. (`.US` en XTB) y crypto spot. No entran: ETFs, acciones de otros
mercados, CFDs, futuros, negocios privados, conexión con brokers, órdenes, impuestos, alertas,
comparación con competidores, saldo en dólares sin invertir ni análisis guardado en octa.

## Reglas

### Operaciones
- Tipos: compra, venta y dividendo. Cada una guarda fecha, moneda, comisión, Tasa de compra y una
  razón opcional de una línea. Compra y venta llevan además cantidad y precio.
- Monedas: USD, USDT y USDC (contadas 1:1 como USD) y COP (pasada a USD con la Tasa de compra).
  Cualquier otra se rechaza con un mensaje claro, igual que una comisión en otra moneda (p. ej. BNB).
- Un intercambio entre cryptos son dos Operaciones: una venta y una compra.

### Posición y ganancia
- **Costo promedio**, con comisiones incluidas. Una venta no cambia el costo promedio restante.
  Ejemplo: 10 a US$100 y 10 a US$200, venta de 5 a US$180 → ganancia realizada US$150.
- Ganancia total = no realizada + realizada + dividendos.
- En COP, el costo usa la Tasa de compra de cada Operación y el valor actual usa la TRM vigente.
  La parte del dólar en lo no realizado es `costo USD × (TRM vigente − tasa promedio)`.
  Ejemplo: US$1.000 a 4.000, el Activo sube 10% y el dólar baja a 3.700 → +70.000 COP
  (+370.000 del Activo, −300.000 del dólar).
- En una venta, la parte del dólar es `costo vendido USD × (tasa de la venta − tasa promedio)`.
- Los splits ajustan las Operaciones anteriores al derivar; la fila guardada no cambia.
- Si se vendió más de lo comprado, se muestra "historial incompleto", nunca una cantidad negativa.

### Importación
- Repetirla no duplica. La clave se arma con broker, día, símbolo, tipo, cantidad y monto, más un
  contador para Operaciones idénticas dentro del mismo lote.
- La garantiza un `unique` en la DB. Se fija al importar: editar o borrar la Operación no la cambia.
- La respuesta dice cuáles se crearon y cuáles se omitieron por repetidas.
- Límite conocido: un screenshot con montos redondeados puede no coincidir con el archivo.

### Precios
- Cada precio guarda moneda, fuente y hora, y la pantalla muestra la hora.
- Se actualiza al abrir octa si tiene más de 15 minutos, y con un botón.
- Si falla, se conserva el último precio con su hora y se avisa. Nunca se oculta el error.

### Valor razonable y Margen de seguridad
- Por método: promedio de 3 años por acción × mediana histórica de `precio de cierre fiscal ÷ ese
  mismo promedio`. Los dos lados usan la misma base: mezclar bases castiga a las empresas que crecen.
- Métodos: ganancias y caja libre. El Valor razonable es su promedio; se muestran los tres números.
- Bancos y aseguradoras usan solo ganancias.
- "No calculable" si el promedio es ≤ 0 o hay menos de 5 años de datos.
- Etiqueta: *Barata* si precio ≤ 0,8 × valor, *Cara* si precio ≥ 1,2 × valor, *Justa* en el medio.
- Barra monocroma con marcador (ADR 0023).
- Referencia calculada el 2026-12-27 para Apple: ganancias ≈ 242, caja libre ≈ 231, precio
  345,67 → *Cara*. Salió de un script descartable; sirve de orden de magnitud, no de fixture.

### Chequeo Graham
Las cinco condiciones de `CONTEXT.md`, mostradas como "3 de 5" con las que fallan. Una condición sin
datos se muestra "sin dato" y no cuenta como falla.

## Decisiones de implementación

- Dominio en `src/investments/`. Activos y Operaciones entran al `Snapshot`; Posición, ganancia,
  Valor razonable y Chequeo Graham son funciones puras.
- PostgREST corta en `max_rows = 1000`: la lectura de Operaciones se pagina.
- Las tablas nuevas llevan RLS, `GRANT` explícitos y policies para clientes OAuth (ADR 0030).
- Una Edge Function `market`, llamada con el JWT del usuario y detrás del `Store`, trae los datos
  externos y los guarda en el Activo. No usa `service_role`. Los clientes OAuth no pueden escribir
  precios ni datos de empresa. Requiere un ADR nuevo, porque el ADR 0030 deja al MCP como única
  superficie server-side.
- Fuentes: Alpaca (precio, historia y splits, **sin probar**: ticket 01), SEC EDGAR (resultados),
  Binance (crypto) y datos.gov.co (TRM, con trm-colombia.vercel.app de respaldo). EDGAR y Alpaca van
  por servidor; la TRM se lee directo.
- EDGAR reporta valores por acción anteriores al split: Apple 2018 aparece como 11,91 y 2,98.
- En modo local, Inversiones se ve en el sidebar con el badge "Requiere cuenta".

## Tickets

1. `01` Probar Alpaca · 2. `02` Operaciones y Posición · 3. `03` Importación por MCP ·
4. `04` Pantalla de portafolio · 5. `05` Precios y TRM · 6. `06` Valoración y detalle ·
7. `07` Sección en Hoy · 8. `08` Lectura por MCP ·
9. `09` Importar el export de XTB desde octa
