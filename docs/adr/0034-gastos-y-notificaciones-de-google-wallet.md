# ADR 0034 — Gastos es una quinta pantalla y lee las notificaciones de Google Wallet

**Status:** Accepted (2027-01-01). Reabre el límite de pantallas de
[ADR 0032](0032-inversiones-cuarta-pantalla.md) a pedido del usuario. El límite sigue vigente para
cualquier otra feature.

**Gastos** (`/expenses`) lleva **Cuentas** y **Movimientos** (gasto, ingreso, transferencia). En
Android, los pagos hechos con Google Wallet se agregan solos.

- **Derivado.** El saldo de una Cuenta, el total del mes y el reparto por categoría salen de los
  Movimientos (`src/expenses/ledger.ts`). No se guardan (ADR 0003).
- **Monedas.** Cada una se suma aparte. No hay conversión: pediría elegir una tasa por día.
- **Captura.** Google no ofrece una API para leer los pagos propios. El APK escucha notificaciones
  (`NotificationListenerService`) y guarda sólo las de Google Wallet, en un archivo que no entra al
  backup. Android no deja pedir el acceso para una sola app: el filtro lo pone octa.
- **El texto se interpreta en la web** (`src/expenses/wallet.ts`), no en Kotlin: Google no documenta
  el formato y puede cambiar, y corregir la web no pide otro APK. Lo que no se entiende queda en el
  teléfono (hasta 300), así una corrección posterior lo recupera.
- **Cuándo.** El servicio guarda los pagos con octa cerrada. Se vuelven Movimientos al abrirla,
  porque la sesión del usuario vive en el WebView.
- **Sin duplicados.** `capture_key` es único por usuario, también en los borrados: una notificación
  repetida no revive un Movimiento borrado. Un pago guardado cuya respuesta se perdió vuelve como
  repetido y ahí se recarga el snapshot (fast-check en `src/expenses/wallet-sync.test.tsx`).
- **Qué es un pago.** Nombra los dígitos de una tarjeta o dice que se pagó. Wallet también avisa
  promociones y saldos con un monto: ésos se quedan en el teléfono.
- **Notificación actualizada.** Android le pone otra hora al reconstruirla, así que su clave cambia. La
  misma notificación, con el mismo monto y a menos de 30 segundos, es el mismo pago.
- **Tarjetas.** Al elegirle Cuenta a un pago, octa aprende de quién es esa tarjeta
  (`accounts.cards`, últimos 4 dígitos).
- **MCP y Agente.** No ven Cuentas ni Movimientos.

**Sin verificar en un teléfono real:** el texto de la notificación y si Wallet la vuelve a publicar. El parser busca el monto y la
tarjeta, no una frase fija.

## Considered Options

- **Importar el extracto del banco:** exacto, pero manual y con un formato por banco. Queda libre
  para después.
- **Leer también las apps de los bancos:** cubre más pagos, pero es un texto por banco y guarda más
  datos ajenos. El pedido era Google Wallet.
- **Mandar los pagos al servidor desde el servicio nativo:** no haría falta abrir octa, pero obliga a
  guardar la sesión fuera del WebView.
- **Dialog**, como Hábitos: no entran la lista del mes y las Cuentas juntas.
