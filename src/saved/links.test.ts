import { expect, test } from "vitest"
import { savedLink, savedName, textParts } from "@/saved/links"

const item = (text: string, image: string | null = null) => ({ text, image })

test("un link solo muestra su sitio y su ruta legible", () => {
  expect(savedLink(item("https://www.ejemplo.com/gu%C3%ADa/react/"))).toEqual({
    href: "https://www.ejemplo.com/gu%C3%ADa/react/",
    host: "ejemplo.com",
    label: "guía/react",
  })
  expect(savedLink(item("https://ejemplo.com"))?.label).toBe("")
})

test("el texto junto al link es su título, también como lo comparte el celular", () => {
  expect(savedLink(item("Una charla\nhttps://ejemplo.com/x"))).toMatchObject({
    label: "Una charla",
    href: "https://ejemplo.com/x",
  })
})

test("se abre en octa lo que un link solo no muestra entero", () => {
  expect(savedLink(item("sin link"))).toBeNull()
  expect(savedLink(item("https://a.com y https://b.com"))).toBeNull()
  expect(savedLink(item(`https://a.com ${"palabra ".repeat(30)}`))).toBeNull()
  expect(savedLink(item("https://a.com", "https://img"))).toBeNull()
})

test("el signo que cierra la frase no es del link, y no se pierde texto", () => {
  const text = "Mirá (https://a.com/x), y https://es.wikipedia.org/wiki/Foo_(bar). Fin"
  const parts = textParts(text)
  expect(parts.flatMap((p) => p.href ?? [])).toEqual([
    "https://a.com/x",
    "https://es.wikipedia.org/wiki/Foo_(bar)",
  ])
  expect(parts.map((p) => p.text).join("")).toBe(text)
  expect(textParts("(https://a.com/Foo_(bar)).")[1].href).toBe("https://a.com/Foo_(bar)")
  // Sólo http(s) es un link.
  expect(textParts("javascript:alert(1) https://")).toEqual([
    { text: "javascript:alert(1) https://" },
  ])
})

test("el nombre es la primera línea, recortada; una imagen sin pie es Imagen", () => {
  expect(savedName(item("Uno\nDos"))).toBe("Uno")
  expect(savedName(item("a".repeat(80)))).toBe(`${"a".repeat(60)}…`)
  expect(savedName(item("", "https://img"))).toBe("Imagen")
  expect(savedName(item("https://ejemplo.com"))).toBe("ejemplo.com")
})
