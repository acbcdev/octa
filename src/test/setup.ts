import "@testing-library/jest-dom"
// Testing Library registra su `cleanup` al cargarse, y un módulo se carga una vez por proceso: sin
// cargarlo acá, sin `--parallel` sólo el primer archivo desmonta entre tests y el DOM se acumula.
import "@testing-library/react"

// jsdom (29) no implementa layout ni ResizeObserver. Los stubs viven acá para no ensuciar el
// código de la app con guardas que en un browser real nunca hacen falta.
Element.prototype.scrollIntoView = () => {}
// coordsAtPos de ProseMirror (focus/scroll tras typing) necesita rects que jsdom no da.
Element.prototype.getClientRects ??= () => [] as unknown as DOMRectList
// Idem sobre Range de texto: PM consulta ClientRects del caret con un Range al hacer scroll
// después de un comando con focus (ej. slash menu → deleteRange). Sin esto, el comando peta.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList
Range.prototype.getBoundingClientRect ??= () =>
  ({
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    width: 0,
    height: 0,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  }) as DOMRect
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
// Idem IntersectionObserver: no-op por default. Los tests que necesiten controlar cuándo un
// elemento "se vuelve visible" (ver review.test.tsx) lo pisan con su propio mock.
globalThis.IntersectionObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof IntersectionObserver
// jsdom no implementa matchMedia. use-mobile.ts decide por innerWidth (jsdom default: 1024,
// desktop) — este stub solo evita el "not implemented" al montar, el listener no hace falta.
window.matchMedia ??= ((query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia

// @tiptap/react destruye el editor con un setTimeout(1) al desmontar. Si el archivo de test termina
// antes, el timer dispara tras el teardown de jsdom ("window is not defined") y Vitest falla el run
// con un Unhandled Error aunque todos los tests pasen. Esperar acá deja que el timer corra a tiempo.
afterEach(() => new Promise((resolve) => setTimeout(resolve, 5)))
