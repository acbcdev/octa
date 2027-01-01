import { Button } from "@/core/ui/button"

// A failed load is not an empty or missing thing: say so and offer the retry.
export function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-4 p-8 text-center">
      <p className="text-sm">No se pudo cargar.</p>
      <Button variant="secondary" onClick={onRetry}>
        Reintentar
      </Button>
    </div>
  )
}
