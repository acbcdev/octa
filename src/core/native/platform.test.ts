import { isNative } from "@/core/native/platform"

afterEach(() => vi.unstubAllGlobals())

test("sin el puente de Capacitor es web", () => {
  expect(isNative()).toBe(false)
})

test("con el puente que inyecta el APK es nativo", () => {
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true })
  expect(isNative()).toBe(true)
})
