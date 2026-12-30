import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react"
import { FileSpreadsheet, Loader2, Upload } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogHeader, DrialogTitle } from "@/core/ui/drialog"
import { Input } from "@/core/ui/input"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import {
  BROKERS,
  linesOf,
  nextAsk,
  planFor,
  readFile,
  rememberPlan,
  type Ask,
  type Line,
  type Plan,
  type Source,
} from "@/investments/broker-file"
import { importKeys, type ImportRow } from "@/investments/import"
import { ASK, KnownTable, MappedTable } from "@/investments/import-table"
import { importedKeys, useImportOperations } from "@/investments/investments.api"

const ACCEPT = [
  ".csv,.tsv,.txt,.xlsx",
  // Android filtra por tipo MIME; el resto, por extensión.
  "text/csv,text/comma-separated-values,text/tab-separated-values,text/plain",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
].join(",")
// ponytail: filas sin virtualizar; si un archivo real pasa de acá, virtualizar la tabla.
const CAP = 500

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

type Start = { id: string; source: Source; plan: Plan; already: ReadonlySet<string> }

// El botón abre el selector de archivos; el dialog sólo se abre con un archivo que se pudo leer. Lo
// que falla y lo que sale bien se avisa con un toast.
export type ImportHandle = { pick: (file: File) => void }

// `hero` es el botón del estado vacío: principal, grande y con texto también en el celular.
export function ImportFile({ ref, hero }: { ref?: React.Ref<ImportHandle>; hero?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const body = useRef<HTMLDivElement>(null)
  // Queda al cerrar: si no, el dialog se vacía mientras se va.
  const [start, setStart] = useState<Start | null>(null)
  const [open, setOpen] = useState(false)
  const [reading, setReading] = useState(false)
  const save = useImportOperations((count) =>
    toast.success(plural(count, "Operación importada", "Operaciones importadas")),
  )

  const pick = async (file: File) => {
    setReading(true)
    try {
      const source = await readFile(file)
      const already = await importedKeys()
      setStart({ id: crypto.randomUUID(), source, plan: planFor(source), already })
      setOpen(true)
      toast.dismiss("import-file")
    } catch (e) {
      toast.error((e as Error).message, {
        id: "import-file",
        action: { label: "Elegir otro", onClick: () => input.current?.click() },
      })
    } finally {
      setReading(false)
    }
  }

  useSafeHotkeys("i", () => input.current!.click(), {
    enabled: !open && !reading && !save.isPending,
  })

  // Un archivo soltado fuera del botón, salvo que ya haya uno en curso.
  useImperativeHandle(ref, () => ({
    pick: (file) => {
      if (!reading && !save.isPending) pick(file)
    },
  }))

  return (
    <>
      <Button
        variant={hero ? "default" : "secondary"}
        size={hero ? "lg" : "default"}
        onClick={() => input.current!.click()}
        disabled={reading || save.isPending}
        aria-busy={reading}
        aria-label="Importar"
        className={hero ? "max-md:h-11" : "max-md:size-11 max-md:px-0"}
      >
        {reading ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <Upload />}
        <span className={cn(!hero && "max-md:hidden")}>Importar</span>
      </Button>
      <FileInput ref={input} label="Archivo del broker" onPick={pick} hidden />
      <Drialog open={open} onOpenChange={setOpen}>
        <DrialogContent
          aria-describedby={undefined}
          // Un solo tamaño en todos los estados: responder una pregunta no mueve nada. Abajo queda lugar
          // para un toast: si falla el guardado, no tapa el botón para reintentar.
          className="flex flex-col outline-none max-md:h-[85dvh] md:h-[min(46rem,calc(100dvh-12rem))] md:max-w-6xl md:p-6"
          // El foco va a lo que sigue, no al nombre del archivo, que es el primer control.
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            focusNext(body.current!)
          }}
          onInteractOutside={(e) => {
            if ((e.target as HTMLElement).closest("[data-sonner-toaster]")) e.preventDefault()
          }}
        >
          <DrialogHeader>
            <DrialogTitle>Importar</DrialogTitle>
          </DrialogHeader>
          <div
            ref={body}
            className="flex min-h-0 flex-1 flex-col gap-4 max-md:px-4 max-md:pb-6 md:mt-2"
          >
            {start && (
              <Review
                key={start.id}
                {...start}
                reading={reading}
                saving={save.isPending}
                onPick={pick}
                onSave={(plan, rows) =>
                  // mutateAsync: importar desde el estado vacío desmonta este botón, y los
                  // callbacks de `mutate` no corren en un componente desmontado.
                  save
                    .mutateAsync({
                      broker: plan.broker.toLowerCase(),
                      rows,
                      already: start.already,
                    })
                    .then(
                      () => {
                        if (start.source.kind === "table") rememberPlan(start.source, plan)
                        setOpen(false)
                      },
                      // El error ya lo avisa la mutación.
                      () => {},
                    )
                }
              />
            )}
          </div>
        </DrialogContent>
      </Drialog>
    </>
  )
}

// La próxima respuesta o, si no falta ninguna, el botón de importar.
const focusNext = (body: HTMLElement) =>
  body
    .querySelector<HTMLElement>("[data-option], [data-submit]:not(:disabled)")
    ?.focus({ preventScroll: true })

function FileInput({
  label,
  onPick,
  ...props
}: { label: string; onPick: (file: File) => void } & React.ComponentProps<"input">) {
  return (
    <input
      {...props}
      type="file"
      accept={ACCEPT}
      aria-label={label}
      onChange={(e) => {
        const file = e.target.files?.[0]
        // Vacío, elegir otra vez el mismo archivo vuelve a avisar.
        e.target.value = ""
        if (file) onPick(file)
      }}
    />
  )
}

const GROUPS = { fresh: "Nuevas", already: "Ya importadas", out: "No se importan" }
type Group = keyof typeof GROUPS
const ORDER = Object.keys(GROUPS) as Group[]

function Review({
  source,
  already,
  plan: initial,
  reading,
  saving,
  onPick,
  onSave,
}: Start & {
  reading: boolean
  saving: boolean
  onPick: (file: File) => void
  // Todas las filas del archivo que son Operaciones, también las ya importadas (ver `importKeys`).
  onSave: (plan: Plan, rows: ImportRow[]) => void
}) {
  const [plan, setPlan] = useState(initial)
  const [chosen, setChosen] = useState<Group | null>(null)
  const [dragging, setDragging] = useState(false)
  // La columna de la opción bajo el puntero.
  const [pointed, setPointed] = useState<number | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const broker = useRef<HTMLInputElement>(null)

  const table = source.kind === "table" ? source : null
  const ask = table && nextAsk(table, plan)
  const lines = useMemo(() => linesOf(source, plan), [source, plan])
  const rows = useMemo(() => lines.flatMap((l) => l.row ?? []), [lines])
  const groups = useMemo(() => {
    const keys = importKeys(plan.broker.toLowerCase(), rows)
    const found: Record<Group, Line[]> = { fresh: [], already: [], out: [] }
    let i = 0
    for (const line of lines)
      found[!line.row ? "out" : already.has(keys[i++]) ? "already" : "fresh"].push(line)
    return found
  }, [lines, rows, plan.broker, already])

  // Primero lo nuevo; si no hay, lo que sí trae el archivo.
  const group =
    chosen && groups[chosen].length > 0
      ? chosen
      : (ORDER.find((g) => groups[g].length > 0) ?? "fresh")
  // Mientras falte un dato los grupos serían una suposición: se ve el archivo entero.
  const shown = ask ? lines : groups[group]
  const count = (type: ImportRow["type"], one: string) => {
    const n = groups.fresh.filter((l) => l.row!.type === type).length
    return n > 0 ? [plural(n, one)] : []
  }
  const summary = [
    ...count("buy", "compra"),
    ...count("sell", "venta"),
    ...count("dividend", "dividendo"),
    ...count("deposit", "depósito"),
    ...count("withdrawal", "retiro"),
  ].join(" · ")

  // Trae a la vista lo que se pregunta.
  const title = ask?.title
  useEffect(() => {
    if (title)
      body
        .current!.querySelector("[data-asked]")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [title])

  // Con el teclado, una respuesta lleva a la siguiente y la última al botón.
  const answer = (next: Plan) => {
    setPlan(next)
    setPointed(null)
    requestAnimationFrame(() => body.current && focusNext(body.current))
  }

  return (
    <div
      ref={body}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const file = e.dataTransfer.files[0]
        if (file && !saving && !reading) onPick(file)
      }}
      className="flex min-h-0 flex-1 flex-col gap-4"
    >
      <div className="flex items-center gap-2 max-md:flex-wrap">
        <div className="mr-auto -ml-3 min-w-0 max-md:basis-full">
          <FileName name={source.file} onPick={onPick} busy={reading} locked={saving || reading} />
        </div>
        <ToggleGroup
          type="single"
          disabled={!table || saving}
          value={plan.kind}
          onValueChange={(kind) => kind && setPlan({ ...plan, kind: kind as Plan["kind"] })}
          className="shrink-0 max-md:h-11"
        >
          <ToggleGroupItem value="stock" className="max-md:h-9">
            Acciones
          </ToggleGroupItem>
          <ToggleGroupItem value="crypto" className="max-md:h-9">
            Crypto
          </ToggleGroupItem>
        </ToggleGroup>
        <Input
          // Se aplica al terminar y no letra por letra: medio nombre es otro broker.
          key={plan.broker}
          ref={broker}
          list="import-brokers"
          defaultValue={plan.broker}
          disabled={!table || saving}
          onBlur={(e) => {
            const name = e.target.value.trim()
            if (name !== plan.broker) setPlan({ ...plan, broker: name })
          }}
          onKeyDown={(e) => {
            const name = e.currentTarget.value.trim()
            if (e.key === "Enter" && name) answer({ ...plan, broker: name })
          }}
          placeholder="Broker"
          aria-label="Broker"
          aria-invalid={!!ask?.broker}
          className={cn("w-40 text-sm max-md:h-11 max-md:w-auto max-md:flex-1", ASK)}
        />
        <datalist id="import-brokers">
          {BROKERS.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2">
        {/* Un solo lugar con un solo alto: primero lo que falta saber, después los grupos. */}
        {ask ? (
          <Question
            ask={ask}
            disabled={saving}
            onAnswer={answer}
            onPoint={setPointed}
            onOther={() => broker.current!.focus()}
            onPick={onPick}
          />
        ) : (
          <ToggleGroup
            type="single"
            aria-label="Operaciones"
            value={group}
            onValueChange={(g) => g && setChosen(g as Group)}
            className="-ml-2.5 h-10 w-auto shrink-0 self-start rounded-none bg-transparent px-0 shadow-none ring-0 max-md:ml-0 max-md:h-11 max-md:w-full max-md:justify-between"
          >
            {ORDER.map((g) => (
              <ToggleGroupItem
                key={g}
                value={g}
                disabled={groups[g].length === 0}
                className="h-8 max-md:h-11 max-md:px-2 max-md:text-xs"
              >
                {GROUPS[g]}
                {/* Lugar para tres cifras: otro número no corre al grupo de al lado. */}
                <span className="min-w-[3ch] text-left font-mono text-xs tabular-nums">
                  {groups[g].length}
                </span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}

        <div
          // Cada grupo empieza desde arriba.
          key={ask ? "all" : group}
          tabIndex={0}
          className={cn(
            "min-h-0 flex-1 overflow-auto overscroll-contain rounded-lg ring-1 ring-border outline-none focus-visible:ring-ring",
            dragging && "ring-foreground",
          )}
        >
          {table ? (
            <MappedTable
              table={table}
              plan={plan}
              setPlan={setPlan}
              lines={shown.slice(0, CAP)}
              locked={saving}
              reasons={!ask && group === "out"}
              asked={ask?.columns ?? []}
              pointed={pointed}
            />
          ) : (
            <KnownTable lines={shown.slice(0, CAP)} />
          )}
          {shown.length > CAP && (
            <p className="sticky left-0 w-fit p-3 text-xs text-muted-foreground">
              +{shown.length - CAP} más
            </p>
          )}
        </div>
      </div>

      <div className="flex min-h-8 items-center gap-4 max-md:flex-wrap">
        <p
          role="status"
          className="mr-auto min-h-5 min-w-0 text-muted-foreground max-md:basis-full"
        >
          {!ask && (summary || "Nada nuevo para importar")}
        </p>
        <Button
          data-submit
          onClick={() => onSave(plan, rows)}
          disabled={saving || reading || !!ask || groups.fresh.length === 0}
          aria-busy={saving}
          className="relative min-w-28 max-md:h-11 max-md:w-full"
        >
          {saving && <Loader2 className="absolute animate-spin motion-reduce:animate-none" />}
          <span className={cn(saving && "opacity-0")}>Importar</span>
        </Button>
      </div>
    </div>
  )
}

// Lo que falta saber, con sus respuestas. Señalar una muestra su columna en la tabla.
function Question({
  ask: { title, options, more, broker },
  disabled,
  onAnswer,
  onPoint,
  onOther,
  onPick,
}: {
  ask: Ask
  disabled: boolean
  onAnswer: (next: Plan) => void
  onPoint: (column: number | null) => void
  onOther: () => void
  onPick: (file: File) => void
}) {
  return (
    <div className="flex h-10 shrink-0 items-center gap-3 rounded-lg bg-muted px-3 max-md:h-13 max-md:gap-1.5 max-md:pr-1">
      <p id="import-question" role="alert" className="shrink-0 font-medium max-md:text-xs">
        {title}
      </p>
      <div
        role="group"
        aria-labelledby="import-question"
        className="-my-1 flex min-w-0 items-center gap-1.5 overflow-x-auto p-1 [scrollbar-width:none]"
      >
        {options.map((o) => (
          <Button
            key={o.column ?? o.label}
            data-option
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => onAnswer(o.next)}
            onPointerEnter={() => onPoint(o.column ?? null)}
            onPointerLeave={() => onPoint(null)}
            onFocus={() => onPoint(o.column ?? null)}
            onBlur={() => onPoint(null)}
            className="gap-2 max-md:h-11 max-md:px-2.5 max-md:text-xs"
          >
            {o.label}
            {o.hint && (
              <span className="font-mono font-normal text-muted-foreground">{o.hint}</span>
            )}
          </Button>
        ))}
        {broker && (
          <Button variant="ghost" size="sm" onClick={onOther} className="max-md:h-11">
            Otro
          </Button>
        )}
        {options.length === 0 && (
          <Button variant="outline" size="sm" asChild className="max-md:h-11">
            <label className="has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
              <FileInput
                label="Elegir otro archivo"
                onPick={onPick}
                data-option
                className="sr-only"
              />
              Elegir otro archivo
            </label>
          </Button>
        )}
      </div>
      {more > 0 && options.length > 0 && (
        <span className="ml-auto shrink-0 text-xs text-muted-foreground max-md:hidden">
          y {more} más
        </span>
      )}
    </div>
  )
}

// El nombre también sirve para cambiar de archivo.
function FileName({
  name,
  onPick,
  busy,
  locked,
}: {
  name: string
  onPick: (file: File) => void
  busy: boolean
  locked: boolean
}) {
  return (
    <Button
      asChild
      variant="ghost"
      className={cn(
        "max-w-full shrink justify-start font-normal max-md:h-11",
        locked && "pointer-events-none",
      )}
    >
      <label
        title="Cambiar archivo"
        className="has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
      >
        <FileInput label="Cambiar archivo" onPick={onPick} disabled={locked} className="sr-only" />
        {busy ? (
          <Loader2 className="animate-spin text-muted-foreground motion-reduce:animate-none" />
        ) : (
          <FileSpreadsheet className="text-muted-foreground" />
        )}
        <span className="truncate">{name}</span>
      </label>
    </Button>
  )
}
