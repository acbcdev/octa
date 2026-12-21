import { describe, expect, it, vi } from "vitest"
import { toast } from "sonner"
import type { Store } from "@/core/store"
import { uploadNoteImageWithToast } from "@/core/components/images"

vi.mock("sonner", () => ({ toast: { promise: vi.fn() } }))

type ImageStore = Pick<Store, "uploadNoteImage">

type PromiseToastOpts = {
  loading: string
  success: string
  error: (e: unknown) => string
}

describe("uploadNoteImageWithToast", () => {
  it("sube la imagen vía el adapter de Store, invoca insert y muestra toast de carga/éxito", async () => {
    const file = new File(["png"], "captura.png", { type: "image/png" })
    const imageStore: ImageStore = {
      uploadNoteImage: vi.fn().mockResolvedValue("https://cdn.example/captura.png"),
    }
    const insert = vi.fn()
    vi.mocked(toast.promise).mockClear()

    uploadNoteImageWithToast(file, insert, imageStore)

    expect(imageStore.uploadNoteImage).toHaveBeenCalledWith(file)
    expect(toast.promise).toHaveBeenCalledTimes(1)
    const [promise, opts] = vi.mocked(toast.promise).mock.calls[0] as [
      Promise<unknown>,
      PromiseToastOpts,
    ]
    await promise
    expect(insert).toHaveBeenCalledWith("https://cdn.example/captura.png")
    expect(opts.loading).toBe("Subiendo imagen…")
    expect(opts.success).toBe("Imagen insertada")
  })

  it("si el adapter falla no llama a insert y formatea el mensaje de error en el toast", async () => {
    const file = new File(["png"], "grande.png", { type: "image/png" })
    const err = new Error("máximo 500 KB")
    const imageStore: ImageStore = {
      uploadNoteImage: vi.fn().mockRejectedValue(err),
    }
    const insert = vi.fn()
    vi.mocked(toast.promise).mockClear()

    uploadNoteImageWithToast(file, insert, imageStore)

    const [promise, opts] = vi.mocked(toast.promise).mock.calls[0] as [
      Promise<unknown>,
      PromiseToastOpts,
    ]
    await expect(promise).rejects.toThrow("máximo 500 KB")
    expect(insert).not.toHaveBeenCalled()
    expect(opts.error(err)).toBe("máximo 500 KB")
    expect(opts.error("fallo desconocido")).toBe("No se pudo subir la imagen")
  })
})
