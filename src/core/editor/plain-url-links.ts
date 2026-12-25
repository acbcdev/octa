import { Extension } from "@tiptap/react"
import { Plugin } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import type { Node } from "@tiptap/pm/model"

// URLs en texto plano (pegadas, importadas o del agente: autolink solo corre al teclear) se
// pintan como <a> vía decoración — el doc no cambia. El click lo abre el handler de Link
// (target.closest("a")), y el estilo sale de `.ProseMirror a` en index.css.
// ponytail: solo http(s); sin `www.` ni dominios pelados. Código y texto ya linkeado se saltan.
const URL_RE = /https?:\/\/[^\s<>"]+/g

function urlDecorations(doc: Node) {
  const decos: Decoration[] = []
  doc.descendants((node, pos) => {
    if (!node.isText || node.marks.some((m) => m.type.name === "link" || m.type.name === "code"))
      return
    for (const m of node.text!.matchAll(URL_RE)) {
      const url = m[0].replace(/[.,;:!?)\]]+$/, "")
      const from = pos + m.index
      decos.push(
        Decoration.inline(from, from + url.length, {
          nodeName: "a",
          href: url,
          target: "_blank",
          rel: "noopener noreferrer nofollow",
        }),
      )
    }
  })
  return DecorationSet.create(doc, decos)
}

export const PlainUrlLinks = Extension.create({
  name: "plainUrlLinks",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        state: {
          init: (_, { doc }) => urlDecorations(doc),
          apply: (tr, old) => (tr.docChanged ? urlDecorations(tr.doc) : old),
        },
        props: {
          decorations(state) {
            return this.getState(state)
          },
        },
      }),
    ]
  },
})
