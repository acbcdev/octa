# 05: Precios actuales y TRM

Status: ready-for-agent
Blocked by: 01, 02, 04

## Acceptance

- [ ] ADR nuevo para la Edge Function `market`, que enmienda el ADR 0030.
- [ ] La función exige un JWT válido, no usa `service_role`, y la key de precios vive solo como secreto del servidor.
- [ ] Trae precio de acciones, precio de crypto, splits y TRM vigente, cada uno con fuente y hora.
- [ ] Al abrir octa actualiza lo que tenga más de 15 minutos; el botón actualiza siempre.
- [ ] Test: si la fuente falla, queda el precio anterior con su hora y el usuario ve el error.
- [ ] El portafolio muestra valor y ganancia en USD y COP, y cuánto vino del dólar.
- [ ] Test: el total del portafolio es la suma de sus filas.

## Comments

- La key de Alpaca se guarda como secreto de Supabase con los nombres `ALPACA_KEY_ID` y
  `ALPACA_SECRET_KEY` (`.scratch/inversiones/wizard.sh`). Los términos están en el ticket 01.
