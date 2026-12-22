import { StrictMode } from "react"
import { renderHook } from "@testing-library/react"
import StarterKit from "@tiptap/starter-kit"
import { Editor } from "@tiptap/react"
import { useAiEdit } from "@/core/components/ai-edit"

const aiPlugins = (editor: Editor) =>
  editor.state.plugins.filter((p) => (p as unknown as { key: string }).key.startsWith("aiEdit$"))

const mount = (editor: Editor) => renderHook(() => useAiEdit(editor), { wrapper: StrictMode })

test("en StrictMode registra el plugin una sola vez y lo saca al desmontar", () => {
  const editor = new Editor({ extensions: [StarterKit] })
  const { unmount } = mount(editor)
  expect(aiPlugins(editor)).toHaveLength(1)
  unmount()
  expect(aiPlugins(editor)).toHaveLength(0)
  editor.destroy()
})

test("un editor ya destruido no revienta por plugin duplicado", () => {
  const editor = new Editor({ extensions: [StarterKit] })
  editor.destroy()
  expect(() => mount(editor)).not.toThrow()
  expect(aiPlugins(editor)).toHaveLength(0)
})
