import type { GoalState } from "@/goals/goals"

// Avance sobre --track. La marca es por dónde iría la meta con un ritmo parejo.
export function GoalBar({ state }: { state: GoalState }) {
  const percent = Math.floor(state.done * 100)
  return (
    <div
      role="progressbar"
      aria-label="Avance"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className="relative h-1.5 w-full"
    >
      <div className="h-full overflow-hidden rounded-xs bg-track">
        <div
          className="h-full rounded-xs bg-foreground transition-[width] duration-300 ease-out motion-reduce:transition-none"
          style={{ width: `${state.done * 100}%` }}
        />
      </div>
      {!state.met && !state.ended && state.expected > 0 && (
        <span
          aria-hidden
          title="Con un ritmo parejo irías por acá"
          className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-xs bg-muted-foreground ring-2 ring-card"
          style={{ left: `${state.expected * 100}%` }}
        />
      )}
    </div>
  )
}
