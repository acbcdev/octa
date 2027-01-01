# Modo de prueba

Para que un agente (o una persona) llegue a cualquier estado de Octa sin cuenta, sin cargar datos a mano y
sin esperar. Solo existe en `pnpm dev`: el build de producción no lo incluye. Código en `src/testing/`.

El mismo enlace da siempre el mismo estado: datos, hora e ids.

## Enlaces

Cualquier ruta de la app ([routes.md](./routes.md)) más `?test=<escenario>`:

| Enlace | Qué abre |
|---|---|
| `/?test=demo` | Hoy, con 60 días de uso |
| `/notebook/nb-sistemas/nota-1?test=demo` | Una nota con todos los formatos |
| `/note/nota-suelta?test=demo` | Una nota sin notebook |
| `/investments/a-aapl?test=demo` | Un Activo (`a-aapl`, `a-ko`, `a-btc`, `a-msft`) |
| `/investments/mercado?test=demo` | El Mercado general |
| `/expenses?test=demo` | Gastos |
| `/chat/chat-1?test=demo` | Un chat guardado del Agente |
| `/habits?test=demo` | Los hábitos |
| `/?test=demo&open=settings` | Ajustes. También `palette`, `cheat`, `habits-list`, `habits-new` |
| `/?test=cronometro` | El cronómetro a un minuto de terminar |
| `/login?test=sin-sesion` | El login; cualquier código entra |

| Parámetro | Valor | Por defecto |
|---|---|---|
| `test` | Escenario. `off` sale del modo | `demo` |
| `seed` | Semilla de datos, ids y `Math.random` | `1` |
| `now` | Hora de arranque, local: `2026-03-02T09:00` | `2026-03-02T09:00` |
| `days` | Días de uso simulado antes de abrir | `0` |
| `open` | Overlay abierto al cargar | ninguno |

Escenarios: `vacio`, `demo`, `cronometro`, `grande`, `local` y `sin-sesion`. `pnpm sim --list` los describe.

Al abrir, los parámetros se van de la URL: recargar conserva lo que hiciste, y abrir el enlace otra vez
empieza de cero. La sesión es de esa pestaña. Los datos reales del navegador no se leen ni se tocan, y
nada sale a internet, salvo a `localhost`.

Con `days`, el usuario simulado también borra: un id fijo como `nb-sistemas` puede ya no estar.

## Reloj y estado: `octa`

En la consola, o con `page.evaluate`:

```js
octa.clock.advance("25m")      // 90s, 25m, 3h, 2d, 1w o milisegundos
octa.clock.set("2026-12-31T23:59")
octa.clock.run()               // deja correr la hora; octa.clock.freeze() la detiene
await octa.state()             // todas las filas, para comprobar sin leer la pantalla
octa.simulation                // qué hizo `days` y si rompió alguna regla
octa.link()                    // el enlace a este escenario en la pantalla actual
octa.reset()                   // vuelve al principio; octa.exit() sale del modo
```

El reloj arranca detenido. `advance` dispara los timers que vencen en el salto, una vez cada uno, como una
laptop que despierta. Las animaciones y los timers cortos siguen con el tiempo real.

## Sin pantalla: `pnpm sim`

Simula a alguien que usa Octa todos los días (repasa, marca hábitos, escribe, borra, compra y vende) por el
mismo `Store` y las mismas derivaciones que la app, y cada día revisa reglas que siempre deben valer.

```bash
pnpm sim                                 # 30 semillas de 90 días
pnpm sim --scenario vacio --seeds 100 --days 30
pnpm sim --seed 7 --seeds 1 --json
```

Si algo falla dice la semilla, el día y la regla, da el enlace que abre ese estado en el navegador y sale
con código 1. Cubre datos y cálculos, no la interfaz: para eso están los enlaces.

## Agregar

- **Un escenario, o los datos de un módulo nuevo:** `src/testing/scenarios.ts`, con ids fijos.
- **Una acción o una regla:** `ACTIONS` y `RULES` en `src/testing/simulate.ts`.
- **Un test unitario con reloj:** `installClock` de `src/testing/clock.ts`, y `uninstall()` al terminar.
