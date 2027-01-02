import { Check, Flag, PiggyBank, Plus, Target } from "lucide-react"
import { ItemIcon } from "@/core/components/icon"
import { shortDay } from "@/core/lib/day"
import { parseDay } from "@/core/store/derive"
import { Button } from "@/core/ui/button"
import { GoalBar } from "@/goals/goal-bar"
import { amountText, isMoney, leftText, paceText, targetText, type GoalEntry } from "@/goals/goals"

// "31 dic"; con el año si no es este.
export const dayLabel = (day: string) => shortDay(parseDay(day).toISOString())

export function GoalIcon({
  entry: { goal, habit },
  className,
}: {
  entry: GoalEntry
  className: string
}) {
  if (goal.habit_id)
    return <ItemIcon icon={habit?.icon ?? null} fallback={Target} className={className} />
  const Icon = isMoney(goal.unit) ? PiggyBank : Flag
  return <Icon className={className} />
}

export function GoalCard({
  entry,
  onOpen,
  onAdd,
}: {
  entry: GoalEntry
  onOpen: () => void
  onAdd: () => void
}) {
  const { goal, state } = entry
  return (
    <div className="relative flex h-full flex-col gap-4 rounded-xl bg-card p-4 shadow-card transition-colors duration-150 ease-out hover:bg-sunken dark:hover:bg-muted">
      <div className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-pill bg-muted">
          <GoalIcon entry={entry} className="size-4.5" />
        </span>
        {/* El botón cubre la tarjeta entera; "+" va por encima. */}
        <button
          type="button"
          onClick={onOpen}
          className="min-w-0 flex-1 cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
        >
          <span className="line-clamp-2 text-base leading-snug font-medium wrap-break-word">
            {goal.name}
          </span>
        </button>
        {/* Con hábito, el avance se registra en el hábito. */}
        {!goal.habit_id && !state.met && !state.ended && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Sumar a ${goal.name}`}
            title="Sumar"
            onClick={onAdd}
            className="relative max-md:size-10"
          >
            <Plus />
          </Button>
        )}
      </div>
      <div className="mt-auto flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-1.5 font-mono tabular-nums">
          <span className="text-xl leading-none tracking-tighter dark:font-light">
            {amountText(state.total, goal.unit)}
          </span>
          <span className="text-xs text-muted-foreground">/ {targetText(goal)}</span>
          <span className="ml-auto flex items-center gap-1 text-sm">
            {state.met && <Check aria-hidden size={14} strokeWidth={3} className="text-signal" />}
            {Math.floor(state.done * 100)}%
          </span>
        </div>
        <GoalBar state={state} />
        <div className="flex justify-between gap-3 font-mono text-xs text-muted-foreground">
          <span className={state.met ? "text-signal" : undefined}>
            {paceText(entry) ?? leftText(entry)}
          </span>
          <span className="shrink-0">{dayLabel(goal.end_day)}</span>
        </div>
      </div>
    </div>
  )
}

export function GoalListRow({
  entry,
  onOpen,
  onAdd,
}: {
  entry: GoalEntry
  onOpen: () => void
  onAdd: () => void
}) {
  const { goal, state } = entry
  return (
    <div className="relative flex items-center gap-3 rounded-xl bg-card px-4 py-3 shadow-card transition-colors duration-150 ease-out hover:bg-sunken dark:hover:bg-muted">
      <GoalIcon entry={entry} className="size-4 shrink-0 text-muted-foreground" />
      <button
        type="button"
        onClick={onOpen}
        className="min-w-0 flex-1 cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
      >
        <span className="block truncate text-sm font-medium">{goal.name}</span>
      </button>
      <div className="w-20 shrink-0">
        <GoalBar state={state} />
      </div>
      <span className="shrink-0 font-mono text-xs tabular-nums text-fg-secondary">
        {amountText(state.total, goal.unit)}
      </span>
      <span className="flex w-11 shrink-0 items-center justify-end gap-1 font-mono text-xs tabular-nums text-muted-foreground">
        {state.met && <Check aria-hidden size={12} strokeWidth={3} className="text-signal" />}
        {Math.floor(state.done * 100)}%
      </span>
      {!goal.habit_id && !state.met && !state.ended && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Sumar a ${goal.name}`}
          title="Sumar"
          onClick={onAdd}
          className="relative"
        >
          <Plus />
        </Button>
      )}
    </div>
  )
}
