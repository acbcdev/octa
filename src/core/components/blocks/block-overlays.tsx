import type { RefObject } from "react"
import type { Editor } from "@tiptap/react"
import type { RunAiEdit } from "@/core/components/ai-edit"
import { BlockGutter } from "@/core/components/blocks/block-gutter"
import { BlockHoldDrag, BlockTouch } from "@/core/components/blocks/block-hold-drag"
import { BlockMarquee } from "@/core/components/blocks/block-marquee"

// Punto de entrada UI del módulo de bloques:
// - desktop (`touch = false`): gutter (+ ⋮⋮ + menú + drop line) + hold-drag + Marquee.
// - touch (`touch = true`): barra sobre el teclado + asa derecha + sheet + hold-drag (sin Marquee).
export function BlockOverlays({
  editor,
  host,
  runAi,
  touch = false,
}: {
  editor: Editor
  host: RefObject<HTMLElement | null>
  runAi: RunAiEdit
  touch?: boolean
}) {
  if (editor.isDestroyed) return null
  if (touch) return <BlockTouch editor={editor} host={host} />
  return (
    <>
      <BlockGutter editor={editor} host={host} runAi={runAi} />
      <BlockHoldDrag editor={editor} host={host} />
      <BlockMarquee editor={editor} host={host} />
    </>
  )
}
