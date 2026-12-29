import { useRef, useState } from "react"
import { Plus } from "lucide-react"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { ImportFile, type ImportHandle } from "@/investments/import-file"

const CURVE = "M1 66 C14 64 20 48 33 50 S52 58 64 36 S84 34 99 8"

// Tres hojas en abanico, de atrás hacia adelante: operaciones, tenencias y rendimiento. `pose` es en
// reposo y `open` con un archivo encima.
const SHEETS = [
  {
    pose: "-translate-x-16 translate-y-3 -rotate-12",
    open: "-translate-x-20 translate-y-3 -rotate-15 dark:bg-muted",
    body: [14, 10, 16, 12, 9].map((width) => (
      <span key={width} className="flex items-center justify-between">
        <span className="h-1.5 rounded-dot bg-muted-foreground/20" style={{ width: width * 3 }} />
        <span className="h-1.5 w-5 rounded-dot bg-muted-foreground/30" />
      </span>
    )),
  },
  {
    pose: "translate-x-16 translate-y-3 rotate-12",
    open: "translate-x-20 translate-y-3 rotate-15 dark:bg-muted",
    body: (
      <span className="flex flex-1 items-end gap-2">
        {[35, 55, 45, 75, 100].map((height) => (
          <span
            key={height}
            className="flex-1 rounded-xs bg-muted-foreground/35"
            style={{ height: `${height}%` }}
          />
        ))}
      </span>
    ),
  },
  {
    pose: "",
    open: "-translate-y-2 dark:bg-track",
    body: (
      <svg viewBox="0 0 100 80" className="w-full flex-1">
        <path d={`${CURVE} V80 H0 Z`} className="fill-foreground/6" />
        <path
          d={CURVE}
          fill="none"
          strokeWidth="1.5"
          strokeLinecap="round"
          className="stroke-muted-foreground"
        />
      </svg>
    ),
  },
]

// Sin Activos, toda la página recibe el archivo del broker.
export function NoAssets({ onAdd }: { onAdd: () => void }) {
  const importer = useRef<ImportHandle>(null)
  const [over, setOver] = useState(false)

  // El dialog de importar vive en un portal: sus eventos suben por React hasta acá, pero no son de
  // esta página.
  const dropped = (e: React.DragEvent) =>
    e.currentTarget.contains(e.target as Node) && e.dataTransfer.types.includes("Files")

  return (
    <div
      onDragOver={(e) => {
        if (!dropped(e)) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
      }}
      onDrop={(e) => {
        if (!dropped(e)) return
        e.preventDefault()
        setOver(false)
        const file = e.dataTransfer.files[0]
        if (file) importer.current?.pick(file)
      }}
      className={cn(
        "group flex min-h-[calc(100dvh-13rem)] flex-col items-center justify-center rounded-2xl py-12 text-center transition-colors duration-200",
        over && "bg-foreground/3",
      )}
    >
      <div aria-hidden className="relative mb-10 h-48 w-full">
        {SHEETS.map((sheet, i) => (
          <span
            key={i}
            className={cn(
              "absolute top-0 left-1/2 -ml-18 flex h-44 w-36 flex-col gap-4 rounded-xl p-5 shadow-hero transition-transform duration-200 ease-out motion-reduce:transition-none",
              // Mientras se lee el archivo.
              "motion-safe:group-has-[[aria-busy=true]]:animate-pulse",
              i === SHEETS.length - 1 ? "bg-hero" : "bg-card",
              over ? sheet.open : sheet.pose,
            )}
          >
            <span className="h-2 w-12 shrink-0 rounded-dot bg-muted-foreground/60" />
            {sheet.body}
          </span>
        ))}
      </div>
      <h2 className="text-2xl font-light tracking-tight">
        {over ? "Soltalo." : "Traé tus inversiones"}
      </h2>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <ImportFile ref={importer} hero />
        <Button variant="ghost" size="lg" onClick={onAdd} className="max-md:h-11">
          <Plus />
          Agregar activo
        </Button>
      </div>
    </div>
  )
}
