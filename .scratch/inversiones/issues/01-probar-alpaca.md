# 01: Probar Alpaca como fuente de precios

Status: resolved
Blocked by: —

Requiere que el usuario cree una cuenta y una key de Alpaca. La key no va al repo ni al chat.

## Acceptance

- [x] El plan gratis devuelve el último precio de 3 acciones que el usuario tiene en XTB. — MET .scratch/inversiones/issues/01-probar-alpaca.md:20
- [x] La diferencia contra XTB, a la misma hora, queda anotada para cada una. — MET .scratch/inversiones/issues/01-probar-alpaca.md:21
- [x] Devuelve cierres mensuales desde 2016 e informa el split 4:1 de Apple de 2020. — MET .scratch/inversiones/issues/01-probar-alpaca.md:22
- [x] Los términos del plan permiten mostrar los precios en una app personal. — MET .scratch/inversiones/issues/01-probar-alpaca.md:31
- [x] Veredicto escrito: Alpaca sirve, o qué fuente la reemplaza. — MET .scratch/inversiones/issues/01-probar-alpaca.md:23

## Resultado (2026-12-28, 17:18 -05)

Los precios no se copian al repo.

- Último precio (IEX): respondió para AMD, ARM y MRVL.
- Diferencia contra XTB: AMD −0,37 %, ARM −0,06 %, MRVL +0,14 %. Medida con el mercado ya cerrado.
- Historia de AAPL: 132 cierres mensuales (2016-01 a 2026-12), sin ajustar y ajustados; informa el split 4:1 con fecha ex 2020-08-31.
- Veredicto: Alpaca sirve para precio, historia y splits, con uso personal (ver términos).

## Comments

- Prueba: `bash .scratch/inversiones/probe-alpaca.sh SYM1 SYM2 SYM3`, con el mercado abierto. Pide las
  keys (Trading API, cuenta Paper) y no las guarda.
- Términos (2026-12-28): [Master Market Data Services User Agreement](https://files.alpaca.markets/disclosures/library/Alpaca+-+Market+Data+-+Master+Services+Agreement.pdf),
  actualizado 2026-10-19.
  - §6(b): un individuo usa los datos sólo para fines personales y no comerciales, y no puede
    redistribuirlos. Mostrarlos a otros usuarios de octa es redistribuir. El registro está cerrado en
    producción (`supabase/config.toml`).
  - §1: el uso por un "AI Tool" es *Non-Display Use*, y entregarlos por un servidor MCP está nombrado
    ("Machine Context Interface"). La licencia cubre sólo los usos declarados. "Market Data" incluye
    los datos derivados que permitan recalcular el precio. Afecta al ticket 08.
  - §9(i): prohíbe poner Market Data en una "Machine Context Interface" (nombra los servidores MCP) o
    en una AI Tool que la retenga, entrene o use para sí, salvo que los Product T&Cs o un Order Form lo
    permitan. Guardarla en la DB no la saca de "Market Data".
  - Sin revisar: los términos por producto (NYSE, Nasdaq).
