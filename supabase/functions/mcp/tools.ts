import { agentTools } from "@/agent/tools"
import type { AgentTool } from "@/core/agent/tool"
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

// Las tools del servidor, por nombre. Inversiones sólo existe acá: el Agente del browser no la lee ni
// la propone.
export const TOOLS = new Map(
  [
    ...agentTools.map(shared),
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
