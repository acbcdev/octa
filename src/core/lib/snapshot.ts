import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationOptions,
} from "@tanstack/react-query"
import { store } from "@/core/store"
import { useToday } from "@/core/lib/day"
import type { Note } from "@/core/types/database"
import type { NoteRef, Snapshot } from "@/core/store/types"

// Una sola query para todo el estado del servidor. Las pantallas no piden tablas: piden hechos
// derivados del mismo snapshot (`derive.ts`), y TanStack memoiza cada `select`.
//
// Antes había seis queryKeys (`notebooks`, `notes`, `note_refs`, `read_stats`, `habits`,
// `habit_log`) y cada mutation tenía que acordarse de invalidar las correctas — la de hábitos
// invalidaba `habit_log` pero no `notebooks`, la de notas invalidaba `notes` y `note_refs`… Con una
// sola key eso deja de ser una decisión.
//
// El costo, dicho: cualquier escritura refetchea todo. A la escala de CONTEXT.md ("los datos son
// CHICOS") es un request de unos cientos de KB; si algún día pesa, el upgrade es paginar el
// snapshot por tabla, no volver a seis keys.
export const SNAPSHOT_KEY = ["snapshot"]

// Escritura que no salió del editor (el Agente aprobó/aplicó/deshizo): los borradores abiertos de
// ESAS notas descartan su estado local y releen. Sin esto el draft (autoridad, ADR 0015) muestra el
// texto viejo y el próximo autosave pisa el cambio. Los demás borradores no se tocan: descartarlos
// borraba lo que el usuario escribía mientras el Agente trabajaba en otra cosa.
const EXTERNAL_WRITE = "octa:external-write"
export const notifyExternalWrite = (noteIds: string[]) =>
  window.dispatchEvent(new CustomEvent(EXTERNAL_WRITE, { detail: noteIds }))
export const onExternalWrite = (fn: (noteIds: string[]) => void) => {
  const handler = (e: Event) => fn((e as CustomEvent<string[]>).detail)
  window.addEventListener(EXTERNAL_WRITE, handler)
  return () => window.removeEventListener(EXTERNAL_WRITE, handler)
}

// What the server confirmed (`base`) plus the sows still on their way, in order. The cache always
// shows base + pending, so a write that fails takes back only its own change.
// `epoch` moves each time a sow starts or settles.
type Sow = (snap: Snapshot | undefined) => Snapshot | undefined
type Optimism = { base: Snapshot | undefined; pending: Sow[]; epoch: number }
const optimisms = new WeakMap<QueryClient, Optimism>()
function optimismOf(qc: QueryClient) {
  let o = optimisms.get(qc)
  if (!o) optimisms.set(qc, (o = { base: undefined, pending: [], epoch: 0 }))
  return o
}

const settleSow = (o: Optimism, step: Sow) => {
  o.pending = o.pending.filter((s) => s !== step)
  o.epoch++
}

// A snapshot read while a write was on its way may lack it. Showing it would hide the change, and
// the next +1 would count from the old amount. The last write to settle asks again.
async function fetchSnapshot(qc: QueryClient) {
  const o = optimismOf(qc)
  const { epoch } = o
  const fresh = await store.snapshot()
  if (o.epoch === epoch && o.pending.length === 0) return fresh
  return qc.getQueryData<Snapshot>(SNAPSHOT_KEY) ?? fresh
}

// Refetch once the last write in flight lands. A write that is failing or waiting for the network
// does not count, or a single stuck one would stop every refetch.
export function reconcileSnapshot(qc: QueryClient) {
  const active = qc.isMutating({
    predicate: (m) => !m.state.isPaused && m.state.failureCount === 0,
  })
  if (active <= 1) qc.invalidateQueries({ queryKey: SNAPSHOT_KEY })
}

export function useSnapshot<T>(select: (snap: Snapshot) => T) {
  // derive.* lee new Date(): cambiar de día re-renderiza al consumidor y su select inline re-corre.
  useToday()
  const qc = useQueryClient()
  return useQuery({
    queryKey: SNAPSHOT_KEY,
    queryFn: () => fetchSnapshot(qc),
    select,
    // Fetch en success + observer en error = el que tiró fue `select` (derive.*): bug, no red.
    // Sube al boundary y lo reporta reactErrorHandler. Los errores de fetch no suben.
    throwOnError: (_, q) => q.state.status === "success",
  })
}

// Toda mutation pasa por acá. ADR 0008 dice "sembrar, no invalidar": el lugar para cumplirlo es
// este módulo, no cada caller — `SNAPSHOT_KEY` deja de ser un interno conocido y las mutations
// declaran hechos, no escriben el cache:
//
// - `mutationFn` recibe un snapshot, así el position de una nota nueva o la fila previa de un +1 no
//   requieren un SELECT: con `sow`, el confirmado por el server (sin los sows en vuelo, tampoco el
//   propio); sin `sow`, el que está en cache.
// - `sow(snap, args)` declara el hecho derivado que el cliente ya puede calcular SIN el server:
//   se siembra en `onMutate` (optimismo de ui-principles 4) y el rollback al fallar lo hace el
//   módulo, no cada caller. Tiene que ser pura: corre de nuevo cuando otra escritura se resuelve.
// - `onStart(args)` corre una vez, en el instante del mutate: para efectos que `sow` no puede tener.
// - Si el server devolvió fila (sólo `notes` la devuelve: WriteResult), el módulo siembra
//   `["note", id]` y el ref en el snapshot — sin esto el editor monta con skeleton y el efecto
//   de auto-corrección de URL rebota a la primera nota (ADR 0008).
// - El `invalidateQueries` queda, pero sin devolver la promesa: refetch de fondo que reconcilia
//   cambios de otro device sin bloquear la navegación.
export function useSnapshotMutation<TArgs, TResult>(
  mutationFn: (args: TArgs, snap: Snapshot | undefined) => Promise<TResult>,
  options: {
    sow?: (snap: Snapshot | undefined, args: TArgs) => Snapshot | undefined
    onStart?: (args: TArgs) => void
  } & Omit<
    UseMutationOptions<TResult, Error, TArgs, { step?: Sow }>,
    "mutationFn" | "onMutate"
  > = {},
) {
  const qc = useQueryClient()
  const { sow, onStart, ...rest } = options
  return useMutation<TResult, Error, TArgs, { step?: Sow }>({
    ...rest,
    mutationFn: (args) =>
      mutationFn(args, (sow && optimismOf(qc).base) ?? qc.getQueryData<Snapshot>(SNAPSHOT_KEY)),
    // `sow` corre sobre el cache en el instante del mutate — no sobre la render, que puede estar
    // vieja: dos taps rápidos aún suman 2 (test habits.api "doble tap").
    onMutate: (args) => {
      onStart?.(args)
      if (!sow) return {}
      // Sin await (el cancel es síncrono): un refetch en vuelo trae el estado del server SIN
      // este tap y pisaría el optimismo → check/uncheck rápido parpadea.
      qc.cancelQueries({ queryKey: SNAPSHOT_KEY })
      const o = optimismOf(qc)
      const previous = qc.getQueryData<Snapshot>(SNAPSHOT_KEY)
      if (o.pending.length === 0) o.base = previous
      const step: Sow = (snap) => sow(snap, args)
      o.pending.push(step)
      o.epoch++
      const next = step(previous)
      if (next && next !== previous) qc.setQueryData(SNAPSHOT_KEY, next)
      return { step }
    },
    onError: (error, args, result, ctx) => {
      if (result?.step) {
        const o = optimismOf(qc)
        settleSow(o, result.step)
        const kept = o.pending.reduce((snap, step) => step(snap) ?? snap, o.base)
        if (o.base) qc.setQueryData(SNAPSHOT_KEY, kept)
      }
      rest.onError?.(error, args, result, ctx)
    },
    onSuccess: (data, args, result, ctx) => {
      if (result?.step) {
        const o = optimismOf(qc)
        settleSow(o, result.step)
        if (o.base) o.base = result.step(o.base) ?? o.base
      }
      rest.onSuccess?.(data, args, result, ctx)
      if (isNoteRow(data)) seedNote(qc, data)
    },
    onSettled: (data, error, args, result, ctx) => {
      rest.onSettled?.(data, error, args, result, ctx)
      // Solo la ÚLTIMA mutation pendiente reconcilia (isMutating cuenta a esta misma): si hay otra
      // en vuelo, el refetch traería un estado intermedio y pisaría su optimismo.
      // Sin `await`: nadie navega colgado del refetch (ADR 0008, medido 372ms).
      reconcileSnapshot(qc)
    },
  })
}

// WriteResult: sólo `notes` devuelve fila (la recién creada). Si hay fila, su query dependiente
// es `["note", id]` y su ref vive en `snap.notes`. La segunda pasada no doble-cuenta: la fase
// optimista (`sow`) ya dejó su hecho en el cache y el refetch reconcilia.
function isNoteRow(data: unknown): data is Note {
  return !!data && typeof data === "object" && "notebook_id" in data
}

function seedNote(qc: ReturnType<typeof useQueryClient>, note: Note) {
  qc.setQueryData(["note", note.id], note)
  const add = (snap: Snapshot | undefined) =>
    snap && { ...snap, notes: [...snap.notes.filter((r) => r.id !== note.id), toRef(note)] }
  qc.setQueryData<Snapshot>(SNAPSHOT_KEY, add)
  const o = optimismOf(qc)
  o.base = add(o.base)
}

const toRef = ({
  id,
  title,
  notebook_id,
  position,
  kind,
  created_at,
  updated_at,
}: Note): NoteRef => ({
  id,
  title,
  notebook_id,
  position,
  kind,
  created_at,
  updated_at,
})
