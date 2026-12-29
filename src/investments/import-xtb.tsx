import { useRef, useState } from "react"
import { Upload } from "lucide-react"
import type { ImportedOperation } from "@/core/types/database"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogHeader, DrialogTitle } from "@/core/ui/drialog"
import { Skeleton } from "@/core/ui/skeleton"
import { dayText, price, rate, units } from "@/investments/format"
import { useImportOperations, useXtbExport } from "@/investments/investments.api"
import { TYPES } from "@/investments/operations"

const TITLE = "Importar de XTB"
// Android filtra por tipo MIME; el resto, por extensión.
const XLSX = ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

// El botón abre el selector de archivos; al elegir uno se revisa en el dialog y ahí se confirma.
export function ImportXtb() {
  const input = useRef<HTMLInputElement>(null)
  // Queda al cerrar: si no, el dialog se vacía mientras se va.
  const [picked, setPicked] = useState<{ id: string; file: File } | null>(null)
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => input.current!.click()}
        aria-label={TITLE}
        title={TITLE}
        className="max-md:size-11 max-md:px-0"
      >
        <Upload />
        <span className="max-md:hidden">{TITLE}</span>
      </Button>
      <input
        ref={input}
        type="file"
        accept={XLSX}
        aria-label="Export de XTB"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          // Vacío, elegir otra vez el mismo archivo vuelve a avisar.
          e.target.value = ""
          if (!file) return
          setPicked({ id: crypto.randomUUID(), file })
          setOpen(true)
        }}
      />
      <Drialog open={open} onOpenChange={setOpen}>
        <DrialogContent aria-describedby={undefined} className="flex flex-col md:max-w-lg">
          <DrialogHeader>
            <DrialogTitle>{TITLE}</DrialogTitle>
          </DrialogHeader>
          {picked && (
            <div className="flex min-h-0 flex-col gap-4 max-md:px-4 max-md:pb-6">
              <Review key={picked.id} {...picked} />
            </div>
          )}
        </DrialogContent>
      </Drialog>
    </>
  )
}

function Review({ id, file }: { id: string; file: File }) {
  const { data, error } = useXtbExport(id, file)
  const save = useImportOperations()
  const created = save.data && new Set(save.data)

  if (error) return <Problem>{error.message}</Problem>
  if (!data)
    return (
      <div className="flex flex-col gap-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
    )

  const { batch, skipped } = data
  return (
    <>
      <div className="flex min-h-0 flex-col gap-6 overflow-y-auto">
        {/* Arriba: al final de una lista larga nadie las ve. */}
        {skipped.length > 0 && (
          <section>
            <h3 id="import-skipped" className="mb-1 text-muted-foreground">
              No se importan
            </h3>
            <ul aria-labelledby="import-skipped">
              {skipped.map((s, i) => (
                <li key={i} className="py-2">
                  <Name symbol={s.symbol}>{s.type}</Name>
                  <span className="block text-xs text-muted-foreground">
                    {dayText(s.day)} · {s.reason}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {batch.length > 0 && (
          <ul aria-label="Operaciones">
            {batch.map((op) => (
              <Line
                key={op.import_key}
                op={op}
                repeated={!!created && !created.has(op.import_key)}
              />
            ))}
          </ul>
        )}
      </div>
      {batch.length === 0 ? (
        <Problem>No hay Operaciones para importar.</Problem>
      ) : created ? (
        <p role="status">
          {created.size} creadas, {batch.length - created.size} repetidas
        </p>
      ) : (
        <Button
          onClick={() => save.mutate(batch)}
          disabled={save.isPending}
          className="self-start max-md:h-11"
        >
          Importar
        </Button>
      )}
    </>
  )
}

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="text-destructive">
      {children}
    </p>
  )
}

function Name({ symbol, children }: { symbol: string; children: React.ReactNode }) {
  return (
    <span className="truncate">
      {symbol && <span className="mr-2 font-mono text-xs">{symbol}</span>}
      {children}
    </span>
  )
}

function Line({ op, repeated }: { op: ImportedOperation; repeated: boolean }) {
  return (
    <li className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 py-2">
      <Name symbol={op.symbol}>
        {TYPES[op.type]}
        {op.type !== "dividend" && (
          <span className="mono ml-2">
            {units(op.quantity!)} × {price(op.price!, op.currency)}
          </span>
        )}
      </Name>
      <span className="mono text-right">
        {price(op.amount ?? op.quantity! * op.price!, op.currency)}
      </span>
      <span className="truncate text-xs text-muted-foreground">
        {dayText(op.day)}
        {op.fee > 0 && ` · comisión ${price(op.fee, op.currency)}`}
      </span>
      {repeated ? (
        <span className="text-right text-xs">Repetida</span>
      ) : (
        <span className="mono-dim text-right" title="Tasa de compra">
          a ${rate(op.rate)}
        </span>
      )}
    </li>
  )
}
