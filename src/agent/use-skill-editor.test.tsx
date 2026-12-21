import { act, renderHook } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { toast } from "sonner"
import { BUILTIN_SKILLS } from "@/core/agent/skills"
import { localStore } from "@/core/store/local-store"
import type { SkillInput, Store } from "@/core/store/types"
import type { SkillRow } from "@/core/types/database"
import { useSkillEditor } from "@/agent/use-skill-editor"

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }))

const explicar = BUILTIN_SKILLS.find((s) => s.name === "explicar")!

function createWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  )
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

afterEach(() => {
  vi.useRealTimers()
})

test("serializa guardados concurrentes y reutiliza el id devuelto por el primer save (fake adapter)", async () => {
  const first = deferred<SkillRow>()
  const calls: SkillInput[] = []
  let seq = 0

  const fakeSkills: Store["skills"] = {
    list: vi.fn(async () => []),
    save: vi.fn((input: SkillInput) => {
      calls.push({ ...input })
      if (calls.length === 1) return first.promise
      return Promise.resolve({
        id: input.id ?? `row-${++seq}`,
        user_id: "local",
        name: input.name,
        description: input.description,
        prompt: input.prompt,
        created_at: "2026-01-01T00:00:00Z",
      })
    }),
    remove: vi.fn(async () => {}),
  }

  const { result } = renderHook(() => useSkillEditor(fakeSkills), { wrapper: createWrapper() })

  act(() => {
    result.current.openNew()
  })
  const key = result.current.open!.key

  let p1!: Promise<void>
  let p2!: Promise<void>
  act(() => {
    p1 = result.current.save(key, {
      name: "poema",
      description: "  primera  ",
      prompt: "  escribí un poema  ",
    })
    p2 = result.current.save(key, {
      name: "poema",
      description: "segunda",
      prompt: "escribí dos poemas",
    })
  })

  // El segundo save no arrancó todavía porque el primero sigue en vuelo.
  await act(async () => {
    await Promise.resolve()
  })
  expect(calls).toHaveLength(1)
  expect(calls[0]).toEqual({
    id: undefined,
    name: "poema",
    description: "primera",
    prompt: "escribí un poema",
  })

  await act(async () => {
    first.resolve({
      id: "assigned-id-1",
      user_id: "local",
      name: "poema",
      description: "primera",
      prompt: "escribí un poema",
      created_at: "2026-01-01T00:00:00Z",
    })
    await Promise.all([p1, p2])
  })

  expect(calls).toHaveLength(2)
  expect(calls[1]).toEqual({
    id: "assigned-id-1",
    name: "poema",
    description: "segunda",
    prompt: "escribí dos poemas",
  })
  expect(result.current.open?.skill).toMatchObject({
    id: "assigned-id-1",
    name: "poema",
    description: "segunda",
    prompt: "escribí dos poemas",
    builtin: false,
  })
})

test("openNew genera claves de cliente únicas incluso en el mismo milisegundo", () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-05-01T12:00:00.000Z"))
  const local = localStore()
  const { result } = renderHook(() => useSkillEditor(local.skills), { wrapper: createWrapper() })

  act(() => result.current.openNew())
  const key1 = result.current.open!.key
  act(() => result.current.openNew())
  const key2 = result.current.open!.key

  expect(key1).not.toBe(key2)
})

test("override de Skill integrado y restauración a fábrica contra localStore", async () => {
  const local = localStore()
  const { result } = renderHook(() => useSkillEditor(local.skills), { wrapper: createWrapper() })

  act(() => {
    result.current.openSkill({ ...explicar, builtin: true })
  })
  const key = result.current.open!.key

  await act(async () => {
    await result.current.save(key, {
      name: explicar.name,
      description: "custom desc",
      prompt: explicar.prompt,
    })
  })

  const [first] = await local.skills.list()
  expect(first).toMatchObject({ name: "explicar", description: "custom desc" })
  expect(result.current.open?.skill).toMatchObject({
    id: first.id,
    builtin: true,
    description: "custom desc",
  })

  // Segundo guardado actualiza la misma fila.
  await act(async () => {
    await result.current.save(key, {
      name: explicar.name,
      description: "custom desc 2",
      prompt: explicar.prompt,
    })
  })
  const rows = await local.skills.list()
  expect(rows).toHaveLength(1)
  expect(rows[0].id).toBe(first.id)
  expect(rows[0].description).toBe("custom desc 2")

  // Restaurar a fábrica borra la fila, vuelve el prompt/descripción original y sube `v`.
  const prevV = result.current.open!.v
  await act(async () => {
    await result.current.remove(key)
  })

  expect(await local.skills.list()).toEqual([])
  expect(result.current.open?.v).toBe(prevV + 1)
  expect(result.current.open?.skill).toEqual({ ...explicar, builtin: true })

  // Volver a editar crea un override nuevo sin reusar el id borrado.
  await act(async () => {
    await result.current.save(key, {
      name: explicar.name,
      description: "re-edited",
      prompt: explicar.prompt,
    })
  })
  const afterReEdit = await local.skills.list()
  expect(afterReEdit).toHaveLength(1)
  expect(afterReEdit[0].id).not.toBe(first.id)
  expect(afterReEdit[0].description).toBe("re-edited")
})

test("crear, borrar skill propio y descartar borrador nuevo sin guardar contra localStore", async () => {
  const local = localStore()
  const removeSpy = vi.spyOn(local.skills, "remove")
  const { result } = renderHook(() => useSkillEditor(local.skills), { wrapper: createWrapper() })

  // Borrador nuevo nunca guardado: remove cierra sin tocar el Store.
  act(() => result.current.openNew())
  const unsavedKey = result.current.open!.key
  await act(async () => {
    await result.current.remove(unsavedKey)
  })
  expect(result.current.open).toBeNull()
  expect(removeSpy).not.toHaveBeenCalled()

  // Skill propio guardado: remove lo borra del Store y cierra el editor.
  act(() => result.current.openNew())
  const key = result.current.open!.key
  await act(async () => {
    await result.current.save(key, { name: "propio", description: "desc", prompt: "haz algo" })
  })
  expect(await local.skills.list()).toHaveLength(1)

  await act(async () => {
    await result.current.remove(key)
  })
  expect(await local.skills.list()).toEqual([])
  expect(result.current.open).toBeNull()
})

test("reporta errores de persistencia (Error y PostgrestError) con toast y estado por clave", async () => {
  let failWith: unknown = { message: "relation skills does not exist", code: "42P01" }
  const fakeSkills: Store["skills"] = {
    list: vi.fn(async () => []),
    save: vi.fn(async (input: SkillInput) => {
      if (failWith) throw failWith
      return {
        id: input.id ?? "ok-1",
        user_id: "local",
        name: input.name,
        description: input.description,
        prompt: input.prompt,
        created_at: "2026-01-01T00:00:00Z",
      }
    }),
    remove: vi.fn(async () => {}),
  }

  const { result } = renderHook(() => useSkillEditor(fakeSkills), { wrapper: createWrapper() })

  act(() => result.current.openSkill({ ...explicar, builtin: true }))
  const key = result.current.open!.key

  await act(async () => {
    await result.current.save(key, {
      name: explicar.name,
      description: "falla",
      prompt: explicar.prompt,
    })
  })

  expect(toast.error).toHaveBeenCalledWith("relation skills does not exist")
  expect(result.current.saveError).toBe("relation skills does not exist")

  // Abrir otro skill aísla el error por clave.
  act(() => result.current.openNew())
  expect(result.current.saveError).toBeNull()

  // Volver al skill con error lo mantiene hasta limpiar o reintentar con éxito.
  act(() => result.current.openSkill({ ...explicar, builtin: true }))
  expect(result.current.saveError).toBe("relation skills does not exist")

  act(() => result.current.clearError(key))
  expect(result.current.saveError).toBeNull()

  // Error estándar de JS también se reporta y un reintento exitoso limpia saveError.
  failWith = new Error("sin conexión")
  await act(async () => {
    await result.current.save(key, {
      name: explicar.name,
      description: "falla 2",
      prompt: explicar.prompt,
    })
  })
  expect(toast.error).toHaveBeenCalledWith("sin conexión")
  expect(result.current.saveError).toBe("sin conexión")

  failWith = null
  await act(async () => {
    await result.current.save(key, {
      name: explicar.name,
      description: "ahora sí",
      prompt: explicar.prompt,
    })
  })
  expect(result.current.saveError).toBeNull()
  expect(result.current.open?.skill.description).toBe("ahora sí")
})
