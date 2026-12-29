# 10: Importar el archivo de cualquier broker

Status: resolved
Blocked by: 09

El usuario sube en Inversiones el archivo que exporta su broker, sea cual sea. octa adivina qué es cada
columna y pregunta sólo lo que no puede adivinar. Un export de XTB se sigue leyendo solo (ticket 09).

## Acceptance

- [x] Se puede importar un `.csv`, `.tsv`, `.txt` o `.xlsx` de un broker que octa no conoce. — MET src/investments/broker-file.ts:73, src/investments/import-file.test.tsx:171, src/investments/broker-file.test.ts:97
- [x] Lo que no se puede adivinar se pregunta de a uno, con las respuestas posibles a la vista. — MET src/investments/broker-file.ts:340, src/investments/broker-file.test.ts:97, src/investments/broker-file.test.ts:125
- [x] Si el archivo no trae un dato necesario, lo dice. — MET src/investments/broker-file.test.ts:138
- [x] Antes de guardar se ve cuántas Operaciones son nuevas, cuántas ya se importaron y cuántas no se importan. — MET src/investments/import-file.tsx:314, src/investments/import-file.test.tsx:107
- [x] Test: al volver a subir un archivo más largo sólo se guarda lo nuevo. — MET src/investments/import-file.test.tsx:150
- [x] Test: una Operación importada y después borrada cuenta como ya importada. — MET src/investments/import-file.test.tsx:164, src/core/store/supabase-store.ts:243
- [x] Test: la clave de la vista previa es la misma que se guarda. — MET src/investments/import.ts:111, src/investments/broker-file.test.ts:251
- [x] Test: de dos compras idénticas con una ya importada, se guarda la otra. — MET src/investments/broker-file.test.ts:257
- [x] Test: el siguiente archivo del mismo broker no vuelve a preguntar, salvo un valor nuevo. — MET src/investments/broker-file.ts:291, src/investments/broker-file.test.ts:178
- [x] Test: cambiar una columna conserva lo ya respondido. — MET src/investments/broker-file.ts:246, src/investments/broker-file.test.ts:146
- [x] Un archivo que no se puede leer avisa con un toast y el dialog no se abre. — MET src/investments/import-file.tsx:60, src/investments/import-file.test.tsx:199
- [x] Test: si falla el guardado, no se guarda nada y se puede reintentar sin empezar de nuevo. — MET src/investments/import-file.test.tsx:217
- [x] Test: los números con coma o punto decimal, y los de un `.xlsx` (`1.2E-2`), se leen bien. — MET src/investments/broker-file.ts:168, src/investments/broker-file.test.ts:40

## Comments

- La pantalla salió de un prototipo con tres direcciones; quedó la que muestra el archivo como tabla.
- La Tasa de compra no se ve en la tabla: se busca al guardar, sólo para lo nuevo, y se edita en la
  Operación.
- Las respuestas se recuerdan por encabezado en `localStorage` (`octa:import-layouts`): en otro
  dispositivo se responden una vez más.
- Una comisión en otra moneda (BTC en una compra de Binance) deja la fila afuera, con el motivo.
- Un archivo genérico no dice si algo es un ETF: entra como acción si el usuario no saca la fila del
  archivo. El de XTB sí lo dice y se rechaza.
- Probado en Chrome a 1470, 1280 y 375 px con archivos inventados, sin guardar. Sin probar con un export
  real de Binance ni de ARQ.
