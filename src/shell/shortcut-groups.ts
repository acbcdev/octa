import { alt, mod } from "@/core/lib/utils"

export const GROUPS: [string, [string, string][]][] = [
  [
    "Global",
    [
      [mod("K"), "Command palette"],
      [mod("/"), "Este cheatsheet"],
      [mod(","), "Ajustes"],
      [mod("."), "Abrir / cerrar el Agente"],
      [mod("B"), "Mostrar / ocultar sidebar"],
      [mod(alt("B")), "Mostrar / ocultar notas del notebook"],
      ["N", "Nuevo notebook"],
      ["G luego H", "Ir a Hoy"],
      ["G luego I", "Ir a Inversiones"],
      ["G luego E", "Ir a Gastos"],
      ["G luego 1-9", "Ir al notebook N del sidebar (9 = el último)"],
      ["Esc", "Cerrar / salir"],
    ],
  ],
  [
    "Repaso",
    [
      ["← / →", "Volver / siguiente, sin contar"],
      ["Enter", "Abrir la nota / marcar leída"],
      [mod("Enter"), "Expandir la nota"],
      ["F", "Repasar flashcards / ver la respuesta"],
      ["→ / ←", "Con la respuesta a la vista: la sabía / no la sabía"],
      ["V", "Guardar para ver luego"],
      ["S", "Agregar suscripción o fecha"],
      ["H luego 1-9", "Registrar el hábito N de la tira"],
    ],
  ],
  [
    "Notebooks",
    [
      ["J / K  ·  ← / →", "Moverse por la lista"],
      ["Enter", "Abrir el notebook seleccionado"],
      ["E", "Editar el notebook seleccionado"],
      ["Delete", "Borrar el notebook seleccionado"],
      ["/", "Buscar"],
    ],
  ],
  [
    "Hábitos",
    [
      ["↑ / ↓", "Moverse por la lista"],
      [`${alt("J")} / ${alt("K")}`, "Hábito siguiente / anterior, también escribiendo"],
    ],
  ],
  [
    "Inversiones",
    [
      ["N", "Agregar activo"],
      ["O", "Agregar Operación (en Todo, depósito)"],
      ["J / K  ·  ← / →", "Moverse entre Activos"],
      ["I", "Importar"],
      ["R", "Actualizar precios"],
    ],
  ],
  [
    "Gastos",
    [
      ["N", "Agregar movimiento"],
      ["← / →", "Mes anterior / siguiente"],
    ],
  ],
  [
    "Nota",
    [
      [mod("Shift+F"), "Focus mode"],
      [mod("Shift+Enter"), "Plegar / desplegar el Desplegable del cursor"],
      [`${alt("J")} / ${alt("K")}`, "Moverse entre notas del notebook"],
      ["/", "Buscar en el índice"],
      ["Esc", "Salir de focus"],
    ],
  ],
]
