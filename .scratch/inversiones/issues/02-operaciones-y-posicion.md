# 02: Guardar Operaciones y derivar la Posición

Status: ready-for-agent
Blocked by: —

## Acceptance

- [ ] Migración con Activos y Operaciones: RLS, `GRANT` explícitos, soft delete y clave de Importación única por usuario.
- [ ] Test SQL: un usuario no lee filas de otro, y un cliente OAuth no puede hacer hard delete ni escribir precios o datos de empresa.
- [ ] El `Snapshot` trae Activos y Operaciones vivos, y no pierde filas con más de 1.000 Operaciones.
- [ ] Test: el ejemplo de costo promedio del spec da US$150.
- [ ] Test: el ejemplo en pesos da +70.000 COP, con +370.000 del Activo y −300.000 del dólar.
- [ ] Test: una compra anterior a un split 4:1 deriva 4× la cantidad y el mismo costo total.
- [ ] Test: vender más de lo comprado da "historial incompleto".
- [ ] Dada una fecha, se obtiene la TRM vigente ese día, incluidos fines de semana y festivos.
- [ ] El backup de datos en Ajustes incluye Activos y Operaciones.
