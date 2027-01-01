import { useSyncExternalStore } from "react"
import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { store } from "@/core/store"
import type { NoteInput } from "@/core/store/types"
import { notifyExternalWrite } from "@/core/lib/snapshot"
import { AgentChat } from "@/core/agent/agent-chat"
import {
  APPROVAL_KEY,
  PROVIDER_KEY,
  createModel,
  parseAgentSettings,
  parseApprovalLevel,
  resolveActive,
} from "@/core/agent/provider"
import { effectiveSkills, type EffectiveSkill } from "@/core/agent/skills"
import { agentTools } from "@/agent/tools"
import { useSkills } from "@/agent/use-skills"

let instance: AgentChat | null = null
let activeQueryClient: QueryClient | null = null
let activeSkills: EffectiveSkill[] = effectiveSkills([])

// Una sola instancia de AgentChat fuera de React: el hilo, el streaming y el undo sobreviven al
// montar/desmontar Sidebar, Drawer, NoteDialog y `/chat/:id`.
export function getAgentChat(): AgentChat {
  return (instance ??= new AgentChat({
    store,
    tools: agentTools,
    resolveModel: async () => {
      const active = resolveActive(parseAgentSettings(localStorage.getItem(PROVIDER_KEY)))
      if (!active) throw new Error("Sin Proveedor configurado")
      return createModel(active.provider, active.modelId)
    },
    getApproval: () => parseApprovalLevel(localStorage.getItem(APPROVAL_KEY)),
    getSkills: () => activeSkills,
    onWrite: (ops) => {
      void activeQueryClient?.invalidateQueries()
      notifyExternalWrite(
        ops.filter((op) => op.entity === "notes").flatMap((op) => (op.after as NoteInput).id ?? []),
      )
    },
  }))
}

export function resetAgentChatForTest() {
  instance?.dispose()
  instance = null
}

// Adaptador fino sobre el singleton `AgentChat`.
export function useAgentChat(routeId?: string) {
  activeQueryClient = useQueryClient()
  activeSkills = useSkills()

  const chat = getAgentChat()
  chat.syncRoute(routeId, { silent: true })
  const snap = useSyncExternalStore(chat.subscribe, chat.getSnapshot)

  return {
    ...snap,
    send: chat.send,
    retry: chat.retry,
    resume: chat.resume,
    approve: chat.approve,
    discard: chat.discard,
    undo: chat.undo,
    stop: chat.stop,
    openChat: chat.openChat,
    remove: chat.remove,
    reset: chat.reset,
  }
}
