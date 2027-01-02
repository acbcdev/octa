import { Plus } from "lucide-react"
import { Button } from "@/core/ui/button"

// Los filtros no dejan ningún notebook. Lo buscado se puede crear con ese nombre.
export function NotebookEmpty({ q, onCreate }: { q: string; onCreate: (name: string) => void }) {
  return (
    <div className="col-span-full flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      Sin resultados.
      {q && (
        <Button
          variant="ghost"
          onClick={() => onCreate(q)}
          className="max-w-full min-w-0 text-foreground max-md:h-11"
        >
          <Plus />
          <span className="truncate">Crear “{q}”</span>
        </Button>
      )}
    </div>
  )
}
