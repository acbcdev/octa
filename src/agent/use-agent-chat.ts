import { useMemo, useRef, useState } from "react"
import { setStored, useStored } from "@/core/lib/hooks/use-stored"
import { CHATS_KEY, parseChats, upsertChat, type Chat, type Meter } from "@/core/agent/chats"
import type { ModelMessage } from "ai"
import { useQueryClient } from "@tanstack/react-query"
import { store } from "@/core/store"
import { notifyExternalWrite } from "@/core/lib/snapshot"
import { createModel, type ProviderConfig } from "@/core/agent/provider"
import { userMessage, type Attachment } from "@/core/agent/attachments"
import { matchSkill } from "@/core/agent/skills"
import type { OpenContext } from "@/core/agent/prompt"
import { settleProposal, type Proposal } from "@/core/agent/proposal"
import { createSession, type UndoResult } from "@/core/agent/session"
import { runTurn, type TurnResult } from "@/core/agent/turn"
import { useApprovalLevel } from "@/agent/approval-picker"
import type { AgentTool } from "@/core/agent/tool"
import { agentTools } from "@/agent/tools"
import { useSkills } from "@/agent/use-skills"

const NO_LIVE = { text: "", reasoning: "" }

// Estado efímero del turno: un solo valor, así un reset no puede quedar a medias.
type TurnState = {
  error: string | null
  // El error vino de un turno (no de aprobar/deshacer): tiene sentido ofrecer Reintentar.
  retryable: boolean
  // Detalle crudo del tool-call inválido que agotó los reintentos (línea de error colapsable).
  malformed: string | null
  last: TurnResult | null
  // La Propuesta del último turno. Un mensaje nuevo la reemplaza: los Borradores eran de ese turno.
  proposal: { value: Proposal; status: "pending" | "applied" | "discarded" } | null
  // La pila de undo vive con el hilo: "Nuevo chat" y recargar la pierden.
  undoable: string[]
  blocked: string[] | null
}
const IDLE: TurnState = {
  error: null,
  retryable: false,
  malformed: null,
  last: null,
  proposal: null,
  undoable: [],
  blocked: null,
}

// El estado efímero (incluida la sesión de Deshacer) pertenece a una instancia del hilo.
function createThread(chat?: Chat, id = chat?.id ?? crypto.randomUUID()) {
  const messages: ModelMessage[] = chat?.messages ?? []
  return {
    id,
    messages,
    meter: chat?.meter ?? null,
    turn: IDLE,
    session: createSession(store),
  }
}

type Thread = ReturnType<typeof createThread>

function routeChat(chats: Chat[], routeId: string) {
  return chats.find((chat) => chat.id === routeId) ?? chats[0]
}

// Cliente fino del núcleo: guarda el hilo (los mensajes persisten en localStorage como Chat;
// undo y Propuesta no) y delega cada turno a `runTurn`. No sabe de loops, tools ni aprobación.
export function useAgentChat(provider: ProviderConfig, modelId: string, routeId?: string) {
  const raw = useStored(CHATS_KEY)
  const chats = useMemo(() => parseChats(raw), [raw])
  const [thread, setThread] = useState(() =>
    createThread(routeId ? routeChat(chats, routeId) : undefined),
  )
  const { id: chatId, messages, meter, turn: turnState, session } = thread
  const { proposal } = turnState
  const [busy, setBusy] = useState(false)
  const canSwitch = !busy && proposal?.status !== "pending"
  // Solo una ruta nueva puede elegir hilo. Si el usuario cambia de chat en el panel, la URL
  // aún muestra el ID anterior hasta que el router lo reemplace; no hay que volver a cargarlo.
  const [previousRouteId, setPreviousRouteId] = useState(routeId)
  if (previousRouteId !== routeId) {
    setPreviousRouteId(routeId)
    if (routeId && routeId !== chatId && canSwitch) {
      const chat = routeChat(chats, routeId)
      if (chat && chat.id !== chatId) setThread(createThread(chat))
    }
  }

  function updateThread(update: (current: Thread) => Thread) {
    // Un turno o Deshacer que termina tarde no escribe en otro hilo, ni en el mismo reabierto.
    setThread((current) => (current.session === session ? update(current) : current))
  }
  const patchTurn = (patch: Partial<TurnState>) =>
    updateThread((current) => ({ ...current, turn: { ...current.turn, ...patch } }))
  const setMessages = (next: ModelMessage[]) =>
    updateThread((current) => ({ ...current, messages: next }))

  // Chats borrados: un turno en vuelo no debe resucitarlos al terminar.
  const deleted = useRef(new Set<string>())
  function persist(id: string, msgs: ModelMessage[], nextMeter?: Meter) {
    if (deleted.current.has(id)) return
    const prev = parseChats(localStorage.getItem(CHATS_KEY))
    setStored(CHATS_KEY, JSON.stringify(upsertChat(prev, id, msgs, Date.now(), nextMeter)))
  }
  // Qué hace el Agente ahora: null = el modelo piensa; si no, el riesgo de la tool en curso.
  const [tool, setTool] = useState<AgentTool["risk"] | null>(null)
  // Texto y razonamiento del paso en curso, mientras llegan (streaming).
  const [live, setLive] = useState({ text: "", reasoning: "" })
  const abort = useRef<AbortController | null>(null)
  const qc = useQueryClient()
  const syncUndo = () => patchTurn({ undoable: session.canUndo() ? session.last() : [] })
  // `retryable`: el error vino de un turno (no de aprobar/deshacer).
  const fail = (e: unknown, retryable = false) =>
    patchTurn({ error: e instanceof Error ? e.message : String(e), retryable })
  const approval = useApprovalLevel()
  const skills = useSkills()

  function refresh() {
    void qc.invalidateQueries()
    notifyExternalWrite()
  }

  // Corre un turno sobre `next` (que ya termina en un mensaje del usuario).
  async function run(next: ModelMessage[], open: OpenContext) {
    setMessages(next)
    persist(chatId, next)
    setBusy(true)
    // Lo del turno anterior se va; el undo y su banner son del hilo y se quedan.
    patchTurn({ error: null, retryable: false, malformed: null, proposal: null })
    const ctl = new AbortController()
    abort.current = ctl
    try {
      const turn = await runTurn({
        model: await createModel(provider, modelId),
        store,
        tools: agentTools,
        messages: next,
        open,
        approval,
        onTool: setTool,
        onStream: setLive,
        // Un paso cerrado: su texto ya está en los mensajes, el vivo arranca de cero.
        onProgress: (progress) => {
          setLive(NO_LIVE)
          setMessages([...next, ...progress])
        },
        onApplied: (ops, inverse) => {
          session.pushApplied(ops, inverse)
          syncUndo()
        },
        abortSignal: ctl.signal,
      })
      // Borrado a mitad del turno: ni se persiste ni se pinta en el chat nuevo.
      if (deleted.current.has(chatId)) return
      const done = [...next, ...turn.messages]
      const m: Meter = {
        context: turn.context,
        parts: turn.parts,
        last: { input: turn.usage.input, output: turn.usage.output },
        session: {
          input: (meter?.session.input ?? 0) + turn.usage.input,
          output: (meter?.session.output ?? 0) + turn.usage.output,
        },
      }
      persist(chatId, done, m)
      updateThread((current) => ({
        ...current,
        messages: done,
        meter: m,
        turn: {
          ...current.turn,
          last: turn,
          malformed: turn.finish === "malformed" ? (turn.malformed ?? "") : null,
          proposal: turn.proposal ? { value: turn.proposal, status: "pending" } : null,
        },
      }))
    } catch (e) {
      if (deleted.current.has(chatId)) return // el abort del borrado no es un error
      // Error crudo del Proveedor (401, CORS, red): el usuario necesita verlo tal cual.
      fail(e, true)
    } finally {
      // Puede haber auto-aplicado escrituras: la UI relee.
      refresh()
      setTool(null)
      setLive(NO_LIVE)
      setBusy(false)
    }
  }

  async function send(text: string, open: OpenContext, attachments: Attachment[] = []) {
    // `/nombre args` expande el Skill como instrucción del turno; un `/foo` inexistente va como texto.
    const hit = matchSkill(text, skills)
    await run(
      [
        ...messages,
        userMessage(text, attachments, hit ? { ...hit.skill, args: hit.args } : undefined),
      ],
      open,
    )
  }

  // Continuar un turno cortado (límite de pasos, detenido): un mensaje más del usuario.
  const resume = (open: OpenContext) => send("Continuá", open)
  // Reintentar tras un error: si el hilo termina en el mensaje del usuario se reenvía tal cual
  // (el modelo nunca llegó a contestar); si no, se le pide continuar.
  const retry = (open: OpenContext) =>
    messages.at(-1)?.role === "user" ? run(messages, open) : resume(open)

  const stop = () => abort.current?.abort()

  // El modelo se entera del desenlace: el tool-result "pendiente" pasa a Aplicado/Descartado en el
  // historial (sin mensaje nuevo ni turno extra: lo lee en el próximo mensaje del usuario).
  function settle(outcome: "applied" | "discarded") {
    if (!proposal) return
    const next = settleProposal(messages, proposal.value.ops, outcome)
    setMessages(next)
    persist(chatId, next)
  }

  // `edited` = la Propuesta con los cuerpos que el usuario tocó en la pestaña Cambios.
  async function approve(edited?: Proposal) {
    if (proposal?.status !== "pending") return
    try {
      await session.apply(edited ?? proposal.value)
      settle("applied")
      patchTurn({ proposal: { ...proposal, status: "applied" }, blocked: null })
    } catch (e) {
      fail(e)
    }
    syncUndo()
    // Aplicó total o parcialmente: la UI relee de todos modos.
    refresh()
  }

  async function undo({ force = false } = {}) {
    try {
      const r: UndoResult = await session.undo({ force })
      patchTurn({ blocked: r.status === "changed" ? r.labels : null })
    } catch (e) {
      fail(e)
    }
    syncUndo()
    refresh()
  }

  const reset = () => setThread(createThread())

  function openChat(id: string) {
    const chat = chats.find((c) => c.id === id)
    if (chat && canSwitch) setThread(createThread(chat))
  }

  function remove(id: string) {
    deleted.current.add(id)
    const remaining = chats.filter((c) => c.id !== id)
    setStored(CHATS_KEY, JSON.stringify(remaining))
    if (id === chatId) {
      abort.current?.abort()
      // Desde un enlace, mantener la pantalla de chat si queda historial; en el panel, empezar vacío.
      setThread(createThread(routeId && !busy ? remaining[0] : undefined))
    }
  }

  const discard = () => {
    if (proposal?.status !== "pending") return
    settle("discarded")
    patchTurn({ proposal: { ...proposal, status: "discarded" } })
  }

  return {
    messages,
    chatId,
    chats,
    canSwitch,
    openChat,
    remove,
    busy,
    tool,
    live,
    ...turnState,
    meter,
    tokens: meter?.session ?? { input: 0, output: 0 },
    stop,
    send,
    retry,
    resume,
    approve,
    discard,
    undo,
    reset,
  }
}
