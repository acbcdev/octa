import { describe, expect, it } from "vitest"
import { moveWidget, parseLayout } from "@/review/home-layout"

const ids = (raw: string | null) => parseLayout(raw).map((w) => w.id)
const DEFAULT = [
  "repaso",
  "flashcards",
  "habitos",
  "guardados",
  "fechas",
  "metas",
  "inversiones",
  "notebooks",
]

describe("parseLayout", () => {
  it("sin nada guardado, o con algo ilegible, es el orden por defecto", () => {
    for (const raw of [null, "", "{", "null", "7", '{"id":"repaso"}'])
      expect(ids(raw)).toEqual(DEFAULT)
  })

  it("conserva orden, ancho y visibilidad", () => {
    const layout = moveWidget(parseLayout(null), "notebooks", "repaso").map((w) =>
      w.id === "habitos" ? { ...w, half: true, hidden: true } : w,
    )
    expect(parseLayout(JSON.stringify(layout))).toEqual(layout)
  })

  it("descarta lo desconocido y lo repetido", () => {
    expect(ids('[{"id":"clima"},null,{"id":"notebooks"},{"id":"notebooks"}]')).toEqual(DEFAULT)
  })

  it("una sección que no estaba guardada entra detrás de la que la precede por defecto", () => {
    const saved = '[{"id":"notebooks"},{"id":"habitos"},{"id":"repaso"}]'
    expect(ids(saved)).toEqual([
      "notebooks",
      "habitos",
      "guardados",
      "fechas",
      "metas",
      "inversiones",
      "repaso",
      "flashcards",
    ])
  })

  it("Flashcards va al lado de Repaso sólo si no hay nada organizado", () => {
    const halves = (raw: string | null) => parseLayout(raw).flatMap((w) => (w.half ? [w.id] : []))
    expect(halves(null)).toEqual(["repaso", "flashcards"])
    expect(halves('[{"id":"repaso","half":false}]')).toEqual([])
  })
})

describe("moveWidget", () => {
  const move = (id: string, target: string) =>
    moveWidget(parseLayout(null), id as "repaso", target as "repaso").map((w) => w.id)

  it("toma el lugar del destino en los dos sentidos", () => {
    expect(move("repaso", "inversiones")).toEqual([
      "flashcards",
      "habitos",
      "guardados",
      "fechas",
      "metas",
      "inversiones",
      "repaso",
      "notebooks",
    ])
    expect(move("notebooks", "flashcards")).toEqual([
      "repaso",
      "notebooks",
      "flashcards",
      "habitos",
      "guardados",
      "fechas",
      "metas",
      "inversiones",
    ])
  })
})
