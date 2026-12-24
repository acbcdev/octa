# 06: Profundizar la exportación de datos y el inspector de almacenamiento

**What to build:** Extraer la orquestación de exportación JSON completa y la contabilidad de uso de `localStorage` a un módulo profundo independiente de UI sobre los seams `Store` y `Storage`, corrigiendo el bug que deja la pantalla de exportación trabada en estado ocupado si falla la lectura de alguna Note y conteniendo el conocimiento de prefijos de claves en un solo lugar.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Un módulo profundo sin dependencias de DOM expone la exportación completa (`exportBackup`, aceptando `Store` y callback de progreso con hidratación concurrente de Notes) y la inspección de uso de almacenamiento por categorías (`inspectStorage`, aceptando `Storage`), respetando ADR 0011 y ADR 0018. — MET src/settings/data-backup.ts:27-48, src/settings/data-backup.ts:77-93
- [x] Si falla `store.snapshot()` o cualquier `store.note()` durante la exportación, la página de exportación captura el error, muestra un toast claro y siempre restaura el estado de reposo para permitir reintentar (nunca queda trabada en "Exportando…"). — MET src/settings/data.tsx:154-184
- [x] La clasificación de claves de almacenamiento se centraliza en el módulo de inspección referenciando constantes compartidas donde existan, retirando el hardcodeo disperso en el markup. — MET src/core/store/local-store.ts:21, src/settings/data-backup.ts:65-73, src/settings/data.tsx:92-128
- [x] Tests directos contra `localStore`, un adapter de `Store` que falla en una Note y `Storage` verifican progreso, integridad del JSON exportado, recuperación de error parcial y contabilidad de bytes por categoría, junto con un test de integración en `ExportPage` que confirma el desbloqueo del botón tras error. — MET src/settings/data-backup.test.ts:19-174, src/settings/data.test.tsx:19-97

## Comments

- Critique #5 y #12 aplicados: `exportBackup` rechaza sin emitir JSON parcial, `ExportPage` reinicia progreso `[0, 0]` al inicio y en `finally`, `inspectStorage` protege `storage.key(i) === null` y documenta el prefijo `"bita-timer"` sin importar `TIMER_KEY`, y los tests validan las claves top-level exactas del respaldo. Merge en `feat/architecture-review-4`: `5d98d67`.
