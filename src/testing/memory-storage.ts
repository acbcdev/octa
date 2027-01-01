// Un `Storage` en memoria. En modo de prueba reemplaza a `localStorage`: los datos reales del
// navegador no se leen ni se tocan.
export class MemoryStorage implements Storage {
  #rows: Map<string, string>

  constructor(entries: Record<string, string> = {}) {
    this.#rows = new Map(Object.entries(entries))
  }
  get length() {
    return this.#rows.size
  }
  key(i: number) {
    return [...this.#rows.keys()][i] ?? null
  }
  getItem(key: string) {
    return this.#rows.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.#rows.set(key, String(value))
  }
  removeItem(key: string) {
    this.#rows.delete(key)
  }
  clear() {
    this.#rows.clear()
  }
  dump(): Record<string, string> {
    return Object.fromEntries(this.#rows)
  }
}
