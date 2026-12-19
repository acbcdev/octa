import { useState } from "react"
import { toast } from "sonner"
import { store } from "@/core/store"

export type UploadStatus = "idle" | "dragging" | "uploading"

// createImageBitmap no decodifica SVG en Chrome; <img> sí. Sin width/height el SVG puede
// dar 0 de tamaño natural: cae a 256 cuadrado.
async function decodeSvg(f: File) {
  const img = new Image()
  const url = URL.createObjectURL(f)
  try {
    img.src = url
    await img.decode()
  } finally {
    URL.revokeObjectURL(url)
  }
  return { img, width: img.naturalWidth || 256, height: img.naturalHeight || 256 }
}

// Reescala a máx 256px y re-encodea a webp (un ícono nunca necesita más). Si el canvas
// falla (gif animado, memoria) sube el original y listo. El SVG es la excepción: el bucket
// lo rechaza (script inline, migración 0004), así que siempre va rasterizado o no va.
async function optimize(f: File): Promise<File | Blob> {
  const svg = f.type === "image/svg+xml"
  try {
    const src = svg ? await decodeSvg(f) : await createImageBitmap(f)
    try {
      const img = "img" in src ? src.img : src
      const max = Math.max(src.width, src.height)
      // Vectorial: escalar hacia arriba no pierde nada, así que el SVG siempre llega a 256.
      const scale = svg ? 256 / max : Math.min(1, 256 / max)
      const canvas = document.createElement("canvas")
      canvas.width = Math.round(src.width * scale)
      canvas.height = Math.round(src.height * scale)
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", 0.85))
      if (svg) return blob ?? Promise.reject(new Error("SVG sin rasterizar"))
      return blob && blob.size < f.size ? blob : f
    } finally {
      if ("close" in src) src.close()
    }
  } catch (e) {
    if (svg) throw e
    return f
  }
}

// Un solo `status` para la subida y el drag: uploading gana sobre dragging (la zona está
// deshabilitada subiendo). Las tres entradas (picker, pegar, soltar) terminan en `upload`.
export function useIconUpload(onUploaded: (url: string) => void) {
  const [status, setStatus] = useState<UploadStatus>("idle")

  const setDragging = (on: boolean) =>
    setStatus((s) => (on && s === "idle" ? "dragging" : !on && s === "dragging" ? "idle" : s))

  async function upload(f: File | undefined) {
    // Sin File: copiar desde Finder o arrastrar desde otra pestaña solo trae texto/URL.
    if (!f) return toast.error("No llegó ninguna imagen — probá con una captura o el archivo")
    // El bucket también valida el tipo, pero cortar acá da un error entendible en vez de un 400.
    if (!f.type.startsWith("image/")) return toast.error("Eso no es una imagen")
    setStatus("uploading")
    try {
      // ponytail: sube al elegir, así que cancelar el diálogo deja el archivo huérfano.
      // Limpiarlos en batch si algún día molesta.
      onUploaded(await store.uploadNotebookIcon(await optimize(f)))
    } catch {
      toast.error("No se pudo subir la imagen")
    } finally {
      setStatus("idle")
    }
  }

  return { status, setDragging, upload }
}
