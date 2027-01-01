import type { LanguageModel, ModelMessage } from "ai"
import type { Note } from "@/core/types/database"
import type { NoteRef, Snapshot, Store, WriteInput } from "@/core/store/types"
import { mapConcurrent } from "@/core/lib/map-concurrent"
import { setStored } from "@/core/hooks/use-stored"
import type { ApprovalLevel } from "@/core/agent/provider"
import { userMessage, type Attachment } from "@/core/agent/attachments"
import { CHATS_KEY, parseChats, upsertChat, type Chat, type Meter } from "@/core/agent/chats"
import type { OpenContext } from "@/core/agent/prompt"
import { matchSkill, type EffectiveSkill } from "@/core/agent/skills"
import {
  isDelete,
  type AgentTool,
  type AgentView,
  type Op,
  type Proposable,
  type ToolContext,
} from "@/core/agent/tool"
import { runTurn, type TurnResult } from "@/core/agent/turn"

export { MAX_STEPS, THINKING_BUDGET, thinkingMs, type TurnResult } from "@/core/agent/turn"

export type Proposal = { ops: Op[] }
export type ProposalState = { value: Proposal; status: "pending" | "applied" | "discarded" }

export type UndoResult =
  | { status: "undone" }
  | { status: "empty" }
  | { status: "changed"; labels: string[] }

export type AgentChatDeps = {
  store: Store
  tools: AgentTool[]
  resolveModel: () => LanguageModel | Promise<LanguageModel>
  getApproval?: () => ApprovalLevel
  getSkills?: () => EffectiveSkill[]
  // Ops that reached the Store; empty when the turn wrote nothing.
  onWrite?: (ops: Op[]) => void
  now?: () => Date
}

export type AgentChatSnapshot = {
  chatId: string
  chats: Chat[]
  messages: ModelMessage[]
  busy: boolean
  canSwitch: boolean
  tool: AgentTool["risk"] | null
  live: { text: string; reasoning: string }
  error: string | null
  retryable: boolean
  malformed: string | null
  last: TurnResult | null
  proposal: ProposalState | null
  undoable: string[]
  blocked: string[] | null
  meter: Meter | null
  tokens: { input: number; output: number }
}

type ProposedOp = { op: Op; toolCallId: string }
type AppliedEntry = { ops: Op[]; undo: Op[] }

const EPOCH = new Date(0).toISOString()
const NO_LIVE = { text: "", reasoning: "" }
const PENDING = "Propuesto (pendiente de aprobación del usuario, aún no aplicado): "
const SETTLED = {
  applied: "Aplicado: ",
  discarded: "DESCARTADO por el usuario, NO se aplicó: ",
}

type EntityHelper = {
  targetKey(op: Op): string
  applyToSnapshot(snap: Snapshot, op: Op): Snapshot
  currentRow(
    store: Store,
    loadSnapshot: () => Promise<Snapshot>,
    op: Op,
  ): Promise<Record<string, unknown> | undefined>
}

function mergeRow<T extends { id: string }>(
  rows: T[],
  creating: boolean,
  after: Record<string, unknown>,
  make: () => T,
): T[] {
  return creating
    ? [...rows, make()]
    : rows.map((r) => (r.id === after.id ? { ...r, ...after } : r))
}

const targetKeyById = (op: Op) =>
  JSON.stringify([op.entity, (op.after as { id?: string }).id ?? op.label])

const ENTITIES: Record<Proposable, EntityHelper> = {
  notebooks: {
    targetKey: targetKeyById,
    applyToSnapshot: (snap, op) => {
      const a = op.after as Record<string, unknown>
      return {
        ...snap,
        notebooks: mergeRow(
          snap.notebooks,
          op.before === null,
          a,
          () =>
            ({
              status: "active",
              started_at: null,
              finished_at: null,
              icon: null,
              source: null,
              area: null,
              imported: false,
              user_id: "",
              deleted_at: null,
              created_at: EPOCH,
              ...a,
            }) as Snapshot["notebooks"][number],
        ),
      }
    },
    currentRow: async (_store, loadSnapshot, op) => {
      const id = (op.after as { id?: string }).id
      return (await loadSnapshot()).notebooks.find((r) => r.id === id) as
        | Record<string, unknown>
        | undefined
    },
  },
  notes: {
    targetKey: targetKeyById,
    applyToSnapshot: (snap, op) => {
      const { content: _content, ...ref } = op.after as Record<string, unknown>
      return {
        ...snap,
        notes: mergeRow(
          snap.notes,
          op.before === null,
          ref,
          () =>
            ({
              notebook_id: null,
              title: "",
              kind: "note",
              position: 0,
              created_at: EPOCH,
              updated_at: EPOCH,
              ...ref,
            }) as NoteRef,
        ),
      }
    },
    currentRow: async (store, _loadSnapshot, op) => {
      const id = (op.after as { id?: string }).id as string
      return store.note(id).catch(() => undefined) as Promise<Record<string, unknown> | undefined>
    },
  },
  habits: {
    targetKey: targetKeyById,
    applyToSnapshot: (snap, op) => {
      const a = op.after as Record<string, unknown>
      return {
        ...snap,
        habits: mergeRow(
          snap.habits,
          op.before === null,
          a,
          () =>
            ({
              icon: null,
              kind: "good",
              metric: "check",
              target: 1,
              period: "day",
              days: null,
              tracks: null,
              user_id: "",
              deleted_at: null,
              created_at: EPOCH,
              ...a,
            }) as Snapshot["habits"][number],
        ),
      }
    },
    currentRow: async (_store, loadSnapshot, op) => {
      const id = (op.after as { id?: string }).id
      return (await loadSnapshot()).habits.find((r) => r.id === id) as
        | Record<string, unknown>
        | undefined
    },
  },
  habit_log: {
    targetKey: (op) => {
      const { habit_id, day } = op.after as WriteInput["habit_log"]
      return JSON.stringify([op.entity, habit_id, day])
    },
    applyToSnapshot: (snap, op) => {
      const row = op.after as Snapshot["habitLog"][number]
      const rest = snap.habitLog.filter((r) => !(r.habit_id === row.habit_id && r.day === row.day))
      return { ...snap, habitLog: [...rest, row] }
    },
    currentRow: async (_store, loadSnapshot, op) => {
      const { habit_id, day } = op.after as WriteInput["habit_log"]
      return (await loadSnapshot()).habitLog.find(
        (r) => r.habit_id === habit_id && r.day === day,
      ) as Record<string, unknown> | undefined
    },
  },
  read_log: {
    targetKey: (op) => JSON.stringify([op.entity, (op.after as WriteInput["read_log"]).note_id]),
    applyToSnapshot: (snap) => snap,
    currentRow: async () => undefined,
  },
}

// Identidad de la fila, no de la operación: un turno puede escribir la misma fila varias veces.
export function opTargetKey(op: Op): string {
  return ENTITIES[op.entity].targetKey(op)
}

function createDrafts(store: Store) {
  const proposed: ProposedOp[] = []
  const view: AgentView = {
    pending: () => new Set(proposed.flatMap(({ op }) => (op.after as { id?: string }).id ?? [])),
    async snapshot() {
      const snap = proposed.reduce(
        (acc, { op }) => ENTITIES[op.entity].applyToSnapshot(acc, op),
        await store.snapshot(),
      )
      // Mismo contrato que el Store: sólo filas vivas, también con borrados sin aprobar.
      const gone = new Set(
        proposed.filter(({ op }) => isDelete(op)).map(({ op }) => (op.after as { id: string }).id),
      )
      if (!gone.size) return snap
      const alive = (r: { id: string }) => !gone.has(r.id)
      return {
        ...snap,
        notebooks: snap.notebooks.filter(alive),
        notes: snap.notes.filter(alive),
        habits: snap.habits.filter(alive),
      }
    },
    async note(id) {
      const mine = proposed
        .map((p) => p.op)
        .filter((o) => o.entity === "notes" && (o.after as { id?: string }).id === id)
      if (mine.some(isDelete)) throw new Error("Nota no encontrada")
      let note: Note
      if (mine[0]?.before === null) {
        note = {
          user_id: "",
          imported: false,
          deleted_at: null,
          content: { type: "doc", content: [] },
          kind: "note",
          ...(mine[0].after as object),
        } as unknown as Note
      } else {
        note = await store.note(id)
      }
      for (const o of mine) note = { ...note, ...(o.after as object) }
      return note
    },
  }
  return {
    view,
    add: (op: Op, toolCallId: string) => proposed.push({ op, toolCallId }),
    entries: () => proposed.slice(),
  }
}

// Único camino de aplicación para `skip` y `approve()`: aplica en orden y acumula inversas
// incrementalmente; si falla a mitad, lo ya aplicado vuelve listo para apilar y liquidar.
async function applyOps(
  store: Store,
  ops: Op[],
): Promise<{ applied: Op[]; inverse: Op[]; error?: unknown }> {
  const applied: Op[] = []
  const inverse: Op[] = []
  for (const op of ops) {
    try {
      await store.save(op.entity, op.after as never, { create: op.before === null })
    } catch (error) {
      return { applied, inverse, error }
    }
    applied.push(op)
    if (op.before) {
      inverse.unshift({
        ...op,
        label: `Deshacer: ${op.label}`,
        before: op.after,
        after: op.before,
      })
    }
  }
  return { applied, inverse }
}

function mapToolTextOutputs(
  messages: ModelMessage[],
  transform: (toolCallId: string, value: string) => string | undefined,
): ModelMessage[] {
  return messages.map((m) => {
    if (m.role !== "tool") return m
    return {
      ...m,
      content: m.content.map((p) => {
        if (p.type !== "tool-result" || p.output.type !== "text") return p
        const next = transform(p.toolCallId, p.output.value)
        if (next === undefined) return p
        return { ...p, output: { ...p.output, value: next } }
      }),
    }
  })
}

function settleByToolCallIds(
  messages: ModelMessage[],
  entries: ProposedOp[],
  outcome: keyof typeof SETTLED,
): ModelMessage[] {
  if (!entries.length) return messages
  const byId = new Map(entries.map((e) => [e.toolCallId, e.op.label]))
  return mapToolTextOutputs(messages, (toolCallId) => {
    const label = byId.get(toolCallId)
    return label === undefined ? undefined : SETTLED[outcome] + label
  })
}

function settlePendingOnLoad(messages: ModelMessage[]): ModelMessage[] {
  return mapToolTextOutputs(messages, (_toolCallId, value) =>
    value.startsWith(PENDING) ? SETTLED.discarded + value.slice(PENDING.length) : undefined,
  )
}

function expectedRows(ops: Op[]) {
  const rows = new Map<string, Op>()
  for (const op of ops) {
    const key = opTargetKey(op)
    const prev = rows.get(key)
    rows.set(key, prev ? { ...op, after: { ...prev.after, ...op.after } } : op)
  }
  return [...rows.values()]
}

async function changedSince(store: Store, ops: Op[]): Promise<string[]> {
  const rows = expectedRows(ops)
  let snapshot: Promise<Snapshot> | undefined
  const loadSnapshot = () => (snapshot ??= store.snapshot())
  const matches = await mapConcurrent(rows, 8, async (op) => {
    const row = await ENTITIES[op.entity].currentRow(store, loadSnapshot, op)
    // Tras un borrado, lo esperado es que la fila ya no esté viva.
    if (isDelete(op)) return row === undefined
    return (
      row !== undefined &&
      Object.entries(op.after).every(([k, v]) => JSON.stringify(row[k]) === JSON.stringify(v))
    )
  })
  return rows.filter((_, i) => !matches[i]).map((op) => op.label)
}

function routeChat(chats: Chat[], routeId: string) {
  return chats.find((chat) => chat.id === routeId) ?? chats[0]
}

export class AgentChat {
  private readonly deps: AgentChatDeps
  private readonly listeners = new Set<() => void>()
  private readonly deleted = new Set<string>()
  private readonly onStorageEvent: (e: Event) => void
  private writingChats = false

  private chatId: string
  private chats: Chat[]
  private messages: ModelMessage[]
  private meter: Meter | null
  private busy = false
  private tool: AgentTool["risk"] | null = null
  private live = NO_LIVE
  private error: string | null = null
  private retryable = false
  private malformed: string | null = null
  private last: TurnResult | null = null
  private proposal: ProposalState | null = null
  private pendingOps: ProposedOp[] = []
  private undoStack: AppliedEntry[] = []
  private blocked: string[] | null = null
  private abort: AbortController | null = null
  private threadToken = Symbol()
  private routeId: string | undefined = undefined
  private snapshot: AgentChatSnapshot

  constructor(deps: AgentChatDeps) {
    this.deps = deps
    this.chats = parseChats(localStorage.getItem(CHATS_KEY))
    this.chatId = crypto.randomUUID()
    this.messages = []
    this.meter = null
    this.snapshot = this.buildSnapshot()

    this.onStorageEvent = (e: Event) => {
      if (this.writingChats) return
      if (e.type === "storage") {
        const key = (e as StorageEvent).key
        if (key !== null && key !== CHATS_KEY) return
      }
      this.handleExternalChatsChange()
    }
    if (typeof window !== "undefined") {
      window.addEventListener(CHATS_KEY, this.onStorageEvent)
      window.addEventListener("storage", this.onStorageEvent)
    }
  }

  dispose() {
    if (typeof window !== "undefined") {
      window.removeEventListener(CHATS_KEY, this.onStorageEvent)
      window.removeEventListener("storage", this.onStorageEvent)
    }
    this.abort?.abort()
    this.listeners.clear()
  }

  getSnapshot = (): AgentChatSnapshot => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private buildSnapshot(): AgentChatSnapshot {
    return {
      chatId: this.chatId,
      chats: this.chats,
      messages: this.messages,
      busy: this.busy,
      canSwitch: !this.busy,
      tool: this.tool,
      live: this.live,
      error: this.error,
      retryable: this.retryable,
      malformed: this.malformed,
      last: this.last,
      proposal: this.proposal,
      undoable: this.undoStack.at(-1)?.ops.map((o) => o.label) ?? [],
      blocked: this.blocked,
      meter: this.meter,
      tokens: this.meter?.session ?? { input: 0, output: 0 },
    }
  }

  private emit() {
    this.snapshot = this.buildSnapshot()
    for (const listener of this.listeners) listener()
  }

  private writeChats(next: Chat[]) {
    this.chats = next
    this.writingChats = true
    try {
      setStored(CHATS_KEY, JSON.stringify(next))
    } finally {
      this.writingChats = false
    }
  }

  private persist(id: string, msgs: ModelMessage[], nextMeter?: Meter) {
    if (this.deleted.has(id)) return
    const prev = parseChats(localStorage.getItem(CHATS_KEY))
    const now = (this.deps.now?.() ?? new Date()).getTime()
    this.writeChats(upsertChat(prev, id, msgs, now, nextMeter))
  }

  private loadThread(chat?: Chat) {
    this.threadToken = Symbol()
    this.chatId = chat?.id ?? crypto.randomUUID()
    this.messages = chat ? settlePendingOnLoad(chat.messages) : []
    this.meter = chat?.meter ?? null
    this.error = null
    this.retryable = false
    this.malformed = null
    this.last = null
    this.proposal = null
    this.pendingOps = []
    this.undoStack = []
    this.blocked = null
    this.busy = false
    this.tool = null
    this.live = NO_LIVE
  }

  private handleExternalChatsChange() {
    const raw = localStorage.getItem(CHATS_KEY)
    const nextChats = parseChats(raw)
    this.chats = nextChats
    const activeGone =
      (raw === null || !nextChats.some((c) => c.id === this.chatId)) &&
      (this.busy || this.messages.length > 0)
    if (activeGone) {
      this.deleted.add(this.chatId)
      this.abort?.abort()
      this.abort = null
      this.loadThread()
    }
    this.emit()
  }

  private settlePendingAsDiscarded() {
    if (this.proposal?.status !== "pending") return
    this.messages = settleByToolCallIds(this.messages, this.pendingOps, "discarded")
    this.pendingOps = []
    this.proposal = { ...this.proposal, status: "discarded" }
    this.persist(this.chatId, this.messages)
  }

  private fail(e: unknown, retryable = false) {
    this.error = e instanceof Error ? e.message : String(e)
    this.retryable = retryable
  }

  private async run(next: ModelMessage[], open: OpenContext) {
    const token = this.threadToken
    const chatId = this.chatId
    const isCurrent = () => this.threadToken === token

    this.messages = next
    this.persist(chatId, next)
    this.busy = true
    this.error = null
    this.retryable = false
    this.malformed = null
    this.proposal = null
    this.pendingOps = []
    this.emit()

    const ctl = new AbortController()
    this.abort = ctl

    const now = this.deps.now?.() ?? new Date()
    const approval = this.deps.getApproval?.() ?? "ask"
    const drafts = createDrafts(this.deps.store)
    const ctx: ToolContext = { view: drafts.view, now }
    const turnApplied: Op[] = []
    let turnInverse: Op[] = []

    try {
      const model = await this.deps.resolveModel()
      if (!isCurrent() || this.deleted.has(chatId)) return

      const turn = await runTurn({
        model,
        tools: this.deps.tools,
        messages: next,
        open,
        abortSignal: ctl.signal,
        now,
        execTool: async (t, args, toolCallId) => {
          if (t.risk === "read") return t.run(args, ctx)
          const op = await t.plan(args, ctx)
          // Borrar pide aprobación en todos los niveles.
          if (approval === "skip" && !isDelete(op)) {
            const res = await applyOps(this.deps.store, [op])
            if (res.error) throw res.error
            turnApplied.push(...res.applied)
            turnInverse = [...res.inverse, ...turnInverse]
            return SETTLED.applied + op.label
          }
          drafts.add(op, toolCallId)
          return PENDING + op.label
        },
        onTool: (risk) => {
          if (!isCurrent()) return
          this.tool = risk
          this.emit()
        },
        onStream: (live) => {
          if (!isCurrent()) return
          this.live = live
          this.emit()
        },
        onProgress: (progress) => {
          if (!isCurrent()) return
          this.live = NO_LIVE
          this.messages = [...next, ...progress]
          this.emit()
        },
      })

      if (!isCurrent() || this.deleted.has(chatId)) return

      const done = [...next, ...turn.messages]
      const m: Meter = {
        context: turn.context,
        parts: turn.parts,
        last: { input: turn.usage.input, output: turn.usage.output },
        session: {
          input: (this.meter?.session.input ?? 0) + turn.usage.input,
          output: (this.meter?.session.output ?? 0) + turn.usage.output,
        },
      }
      this.persist(chatId, done, m)
      this.messages = done
      this.meter = m
      this.last = turn
      this.malformed = turn.finish === "malformed" ? (turn.malformed ?? "") : null
      const proposedEntries = drafts.entries()
      this.pendingOps = proposedEntries
      this.proposal = proposedEntries.length
        ? { value: { ops: proposedEntries.map((e) => e.op) }, status: "pending" }
        : null
    } catch (e) {
      if (!isCurrent() || this.deleted.has(chatId)) return
      this.fail(e, true)
    } finally {
      if (isCurrent() && !this.deleted.has(chatId) && turnInverse.length) {
        this.undoStack.push({ ops: turnApplied, undo: turnInverse })
      }
      if (isCurrent()) {
        this.tool = null
        this.live = NO_LIVE
        this.busy = false
        if (this.abort === ctl) this.abort = null
        this.emit()
      }
      this.deps.onWrite?.(turnApplied)
    }
  }

  send = async (text: string, open: OpenContext, attachments: Attachment[] = []) => {
    if (this.busy) return
    this.settlePendingAsDiscarded()
    const skills = this.deps.getSkills?.() ?? []
    const hit = matchSkill(text, skills)
    await this.run(
      [
        ...this.messages,
        userMessage(text, attachments, hit ? { ...hit.skill, args: hit.args } : undefined),
      ],
      open,
    )
  }

  resume = (open: OpenContext) => this.send("Continuá", open)

  retry = (open: OpenContext) => {
    if (this.busy) return Promise.resolve()
    if (this.messages.at(-1)?.role === "user") {
      this.settlePendingAsDiscarded()
      return this.run(this.messages, open)
    }
    return this.resume(open)
  }

  stop = () => {
    this.abort?.abort()
  }

  approve = async () => {
    if (this.proposal?.status !== "pending") return
    const token = this.threadToken
    const entries = this.pendingOps
    const { applied, inverse, error } = await applyOps(
      this.deps.store,
      entries.map((e) => e.op),
    )
    if (this.threadToken !== token) return

    if (applied.length > 0) {
      if (inverse.length > 0) {
        this.undoStack.push({ ops: applied, undo: inverse })
      }
      const appliedEntries = entries.slice(0, applied.length)
      this.messages = settleByToolCallIds(this.messages, appliedEntries, "applied")
      this.persist(this.chatId, this.messages)
    }

    if (error !== undefined) {
      const remaining = entries.slice(applied.length)
      this.pendingOps = remaining
      this.proposal = remaining.length
        ? { value: { ops: remaining.map((e) => e.op) }, status: "pending" }
        : { ...this.proposal, status: "applied" }
      this.fail(error, false)
    } else {
      this.pendingOps = []
      this.proposal = { ...this.proposal, status: "applied" }
      this.blocked = null
      this.error = null
    }
    this.emit()
    this.deps.onWrite?.(applied)
  }

  discard = () => {
    if (this.proposal?.status !== "pending") return
    this.settlePendingAsDiscarded()
    this.emit()
  }

  undo = async ({ force = false } = {}): Promise<UndoResult> => {
    const token = this.threadToken
    const top = this.undoStack.at(-1)
    if (!top) return { status: "empty" }
    let written: Op[] = []
    try {
      if (!force) {
        const labels = await changedSince(
          this.deps.store,
          top.ops.filter((o) => o.before !== null),
        )
        if (this.threadToken !== token) return { status: "changed", labels }
        if (labels.length) {
          this.blocked = labels
          this.emit()
          return { status: "changed", labels }
        }
      }
      const { applied, error } = await applyOps(this.deps.store, top.undo)
      written = applied
      if (error !== undefined) throw error
      if (this.threadToken !== token) return { status: "undone" }
      this.undoStack.pop()
      this.blocked = null
      this.emit()
      this.deps.onWrite?.(written)
      return { status: "undone" }
    } catch (e) {
      if (this.threadToken === token) {
        this.fail(e, false)
        this.emit()
      }
      this.deps.onWrite?.(written)
      return { status: "empty" }
    }
  }

  openChat = (id: string) => {
    if (this.busy || id === this.chatId) return
    const chat = this.chats.find((c) => c.id === id)
    if (!chat) return
    this.settlePendingAsDiscarded()
    this.loadThread(chat)
    this.emit()
  }

  syncRoute = (routeId?: string, opts?: { silent?: boolean }) => {
    if (routeId === this.routeId) return
    this.routeId = routeId
    if (!routeId || routeId === this.chatId || this.busy) return
    const chat = routeChat(this.chats, routeId)
    if (!chat || chat.id === this.chatId) return
    this.settlePendingAsDiscarded()
    this.loadThread(chat)
    if (opts?.silent) this.snapshot = this.buildSnapshot()
    else this.emit()
  }

  remove = (id: string) => {
    this.deleted.add(id)
    const remaining = this.chats.filter((c) => c.id !== id)
    this.writeChats(remaining)
    if (id === this.chatId) {
      const wasBusy = this.busy
      this.abort?.abort()
      this.abort = null
      this.loadThread(this.routeId && !wasBusy ? remaining[0] : undefined)
    }
    this.emit()
  }

  reset = () => {
    if (this.busy) return
    this.settlePendingAsDiscarded()
    this.loadThread()
    this.emit()
  }
}
