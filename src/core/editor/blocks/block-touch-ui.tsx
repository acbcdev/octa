import { useState } from "react"
import { useEventListener } from "@/core/hooks/use-event-listener"
import {
  ArrowLeftIcon,
  CopyIcon,
  KeyboardOffIcon,
  PlusIcon,
  Trash2Icon,
  TypeIcon,
} from "lucide-react"
import type { Editor } from "@tiptap/react"
import { CONVERTS } from "@/core/editor/blocks/block-menu"
import { currentBlock, type BlockTarget } from "@/core/editor/blocks/block-tree"
import {
  blockPreview,
  duplicateBlocks,
  insertBelow,
  removeBlocks,
} from "@/core/editor/blocks/block-ops"
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/core/ui/drawer"
import { cn } from "@/core/lib/utils"

const BTN =
  "grid h-11 min-w-11 shrink-0 cursor-pointer place-items-center rounded-lg px-2 transition-[background-color,scale] duration-150 ease-out active:scale-95 active:bg-muted [&_svg]:size-5"

const ROW =
  "flex h-12 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-base transition-colors duration-150 ease-out active:bg-muted [&_svg]:size-5 [&_svg]:text-muted-foreground"

const measureInset = (vv: VisualViewport | null) =>
  vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0

function useKeyboardInset() {
  const vv = window.visualViewport
  const [inset, setInset] = useState(() => measureInset(vv))
  useEventListener(vv, "resize", () => setInset(measureInset(vv)))
  useEventListener(vv, "scroll", () => setInset(measureInset(vv)))
  return inset
}

const insertWithSlash = (e: Editor, t: BlockTarget) => {
  if (insertBelow(e, t)) e.commands.insertContent("/")
}

const onBlock = (e: Editor, fn: (t: BlockTarget) => unknown) => () => {
  const t = currentBlock(e)
  if (t) fn(t)
}

export function BlockBar({ editor }: { editor: Editor }) {
  const inset = useKeyboardInset()
  const [convert, setConvert] = useState(false)
  const on = (fn: (t: BlockTarget) => unknown) => onBlock(editor, fn)
  const target = currentBlock(editor) ?? undefined
  return (
    <div
      onPointerDown={(e) => e.preventDefault()}
      style={{ bottom: inset }}
      className={cn(
        "fixed inset-x-0 z-40 flex items-center gap-0.5 overflow-x-auto border-t bg-popover px-1",
        inset > 0
          ? "h-12"
          : "h-[calc(3rem+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)]",
      )}
    >
      {convert ? (
        <>
          <button className={BTN} aria-label="Volver" onClick={() => setConvert(false)}>
            <ArrowLeftIcon />
          </button>
          {CONVERTS.map((c) => (
            <button
              key={c.label}
              className={BTN}
              aria-label={c.label}
              disabled={!c.can(editor, target)}
              onClick={() => {
                on((t) => c.apply(editor, t))()
                setConvert(false)
              }}
            >
              {c.icon}
            </button>
          ))}
        </>
      ) : (
        <>
          <button
            className={BTN}
            aria-label="Insertar bloque"
            onClick={on((t) => insertWithSlash(editor, t))}
          >
            <PlusIcon />
          </button>
          <button className={BTN} aria-label="Convertir en…" onClick={() => setConvert(true)}>
            <TypeIcon />
          </button>
          <button
            className={BTN}
            aria-label="Duplicar bloque"
            onClick={on((t) => duplicateBlocks(editor.view, [t]))}
          >
            <CopyIcon />
          </button>
          <button
            className={cn(BTN, "text-destructive")}
            aria-label="Borrar bloque"
            onClick={on((t) => removeBlocks(editor.view, [t]))}
          >
            <Trash2Icon />
          </button>
          <button
            className={cn(BTN, "ml-auto")}
            aria-label="Cerrar teclado"
            onClick={() => editor.commands.blur()}
          >
            <KeyboardOffIcon />
          </button>
        </>
      )}
    </div>
  )
}

export function BlockSheet({
  editor,
  open,
  onClose,
}: {
  editor: Editor
  open: boolean
  onClose: () => void
}) {
  const target = open ? (currentBlock(editor) ?? undefined) : undefined
  const run = (fn: (t: BlockTarget) => unknown) => () => {
    onClose()
    setTimeout(onBlock(editor, fn), 50)
  }
  return (
    <Drawer open={open} onOpenChange={(o) => !o && onClose()}>
      <DrawerContent>
        <DrawerTitle className="sr-only">Acciones del bloque</DrawerTitle>
        <DrawerDescription className="sr-only">
          Convertir, insertar, duplicar o borrar
        </DrawerDescription>
        <div className="px-4 pt-3 pb-2">
          <p className="eyebrow">Bloque</p>
          <p className="truncate text-base font-medium">{open ? blockPreview(editor) : ""}</p>
        </div>
        <p className="px-4 pb-1.5 text-2xs text-muted-foreground">Convertir en</p>
        <div className="flex gap-2 overflow-x-auto px-4 pb-3">
          {CONVERTS.map((c) => (
            <button
              key={c.label}
              disabled={!c.can(editor, target)}
              onClick={run((t) => c.apply(editor, t))}
              className="flex h-14 min-w-16 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border text-2xs text-muted-foreground transition-[background-color,scale] duration-150 ease-out active:scale-95 active:bg-muted disabled:opacity-40 [&_svg]:size-4 [&_svg]:text-foreground"
            >
              {c.icon}
              {c.label}
            </button>
          ))}
        </div>
        <div className="border-t px-2 py-2">
          <button className={ROW} onClick={run((t) => insertWithSlash(editor, t))}>
            <PlusIcon /> Insertar debajo
          </button>
          <button className={ROW} onClick={run((t) => duplicateBlocks(editor.view, [t]))}>
            <CopyIcon /> Duplicar
          </button>
          <button
            className={cn(ROW, "text-destructive [&_svg]:text-destructive")}
            onClick={run((t) => removeBlocks(editor.view, [t]))}
          >
            <Trash2Icon /> Borrar
          </button>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
