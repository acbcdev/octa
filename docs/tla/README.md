# Modelos TLA+

Dos modelos chicos del orden de eventos entre la app y el servidor. TLC prueba todos los órdenes.

| Modelo | Código | Invariante |
| --- | --- | --- |
| `HabitTaps.tla` | `src/core/lib/snapshot.ts`, `src/habits/habits.api.ts` | Todo toque no reportado como fallido está en el servidor |
| `NoteDraft.tla` | `src/notes/notes.api.ts` | No se pierde nada de lo escrito, y una nota abierta nunca muestra texto viejo |

Con `Fixed = FALSE` (el código anterior) TLC encuentra los contraejemplos; con `TRUE` no hay ninguno.

```sh
cd docs/tla
java -cp tla2tools.jar tlc2.TLC -deadlock NoteDraft   # -deadlock: terminar sin nada pendiente es válido
```

Las mismas invariantes corren sobre los hooks reales con fast-check, en `pnpm test`:
`src/habits/habits.sync.test.tsx` y `src/notes/notes.sync.test.tsx`.

## Al cambiar una máquina de estados

1. Modelar el cambio y buscar contraejemplos (TLC o fast-check).
2. Reproducir cada uno en la app real, en `e2e/sync-races.spec.ts`: `e2e/fake-supabase.ts` deja elegir
   en qué orden llegan y responden los pedidos (`pnpm e2e sync-races`).
3. Recién entonces corregir. Un contraejemplo que no se reproduce es un error del modelo.

## Qué no cubren

- La misma nota editada a la vez en dos dispositivos (aceptado en ADR 0015).
- El Agente cambiando la misma nota que se está escribiendo: el borrador se descarta.
- Un hábito que el servidor rechaza cinco veces seguidas (unos 15 segundos): se avisa y se pierde.
