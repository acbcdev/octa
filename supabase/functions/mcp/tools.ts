import { agentTools } from "@/agent/tools"
import { asData } from "@/core/agent/prompt"
import type { AgentTool } from "@/core/agent/tool"
import { docToMarkdown } from "@/core/lib/tiptap-markdown"
import { importTool } from "@/investments/import"
import { investmentTools } from "@/investments/investments.tools"
import type { McpHandlerDeps, McpSession } from "./handler.ts"

type McpTool = {
  name: string
  description: string
  schema: object
  risk: AgentTool["risk"]
  run(
    args: Record<string, unknown>,
    session: McpSession,
    deps: Pick<McpHandlerDeps, "rateOn">,
  ): Promise<string> | string
}

// Las del Agente. Acá no hay borrador: lo que planean se aplica al instante.
const shared = (tool: AgentTool): McpTool => ({
  ...tool,
  async run(args, session) {
    const ctx = { view: session.view, now: new Date() }
    if (tool.risk === "read") return tool.run(args, ctx)
    const op = await tool.plan(args, ctx)
    await session.applyOp(op)
    return op.label
  },
})

const idSchema = (key: string) => ({
  type: "object",
  properties: { [key]: { type: "string" } },
  required: [key],
  additionalProperties: false,
})

// Las versiones son el deshacer de lo que escribe este servidor: el Agente tiene el suyo.
const versionTools: McpTool[] = [
  {
    name: "list_note_versions",
    description:
      "Lista las versiones anteriores del cuerpo de una nota (hasta 2, de la más nueva a la más vieja): version_id, fecha y cuerpo en Markdown.",
    schema: idSchema("note_id"),
    risk: "read",
    async run(args, session) {
      const versions = await session.noteVersions(args.note_id as string)
      if (!versions.length) return "La nota no tiene versiones anteriores."
      return versions
        .map((v) =>
          asData("nota", { version_id: v.id, fecha: v.created_at }, docToMarkdown(v.content)),
        )
        .join("\n")
    },
  },
  {
    name: "restore_note_version",
    description:
      "Reemplaza el cuerpo de la nota por una versión anterior, tal como estaba; el cuerpo actual queda guardado como versión. El version_id sale de list_note_versions.",
    schema: idSchema("version_id"),
    risk: "unsafe",
    async run(args, session) {
      await session.restoreNoteVersion(args.version_id as string)
      return "Versión restaurada."
    },
  },
]

// Las tools del servidor, por nombre. Inversiones y versiones sólo existen acá: el Agente del browser
// no las lee ni las propone.
export const TOOLS = new Map(
  [
    ...agentTools.map(shared),
    ...versionTools,
    ...investmentTools.map((tool): McpTool => ({
      ...tool,
      run: async (args, session, { rateOn }) =>
        tool.run(await session.investments(), args, rateOn),
    })),
    {
      ...importTool,
      risk: "safe",
      run: (args, session, { rateOn }) =>
        importTool.run(args, { rateOn, save: session.importOperations }),
    } satisfies McpTool,
  ].map((tool) => [tool.name, tool]),
)
