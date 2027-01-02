import { useState } from "react"
import { ArrowLeft, Check, Pencil, Trash2 } from "lucide-react"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { todayKey } from "@/core/lib/day"
import { cn } from "@/core/lib/utils"
import type { Goal, GoalLog } from "@/core/types/database"
import { Button } from "@/core/ui/button"
import { Input } from "@/core/ui/input"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import { GoalBar } from "@/goals/goal-bar"
import { dayLabel, GoalIcon } from "@/goals/goal-card"
import { CONTROL, DATE } from "@/goals/goal-form"
import { useAddProgress, useDeleteProgress } from "@/goals/goals.api"
import { amountText, isMoney, leftText, paceText, targetText, type GoalEntry } from "@/goals/goals"

export function GoalDetail({
  entry,
  onBack,
  onEdit,
  onDelete,
}: {
  entry: GoalEntry
  onBack?: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const { goal, state, habit, log } = entry
  const remove = useDeleteProgress()
  const [deleting, setDeleting] = useState<GoalLog | null>(null)
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-6 max-md:p-4">
      <div className="flex items-start gap-1">
        {onBack && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Volver"
            onClick={onBack}
            className="-ml-2 md:hidden max-md:size-11"
          >
            <ArrowLeft />
          </Button>
        )}
        <h3 className="min-w-0 flex-1 self-center text-xl leading-snug font-semibold wrap-break-word">
          {goal.name}
        </h3>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Editar meta"
          title="Editar"
          onClick={onEdit}
          className="max-md:size-11"
        >
          <Pencil />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Borrar meta"
          title="Borrar"
          onClick={onDelete}
          className="hover:text-destructive max-md:size-11"
        >
          <Trash2 />
        </Button>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 font-mono tabular-nums">
          <span className="text-stat">{amountText(state.total, goal.unit)}</span>
          <span className="text-sm text-muted-foreground">/ {targetText(goal)}</span>
          <span className="ml-auto flex items-center gap-1 text-base">
            {state.met && <Check aria-hidden size={16} strokeWidth={3} className="text-signal" />}
            {Math.floor(state.done * 100)}%
          </span>
        </div>
        <GoalBar state={state} />
        <div className="flex justify-between gap-3 font-mono text-xs text-muted-foreground">
          <span className={state.met ? "text-signal" : undefined}>
            {[leftText(entry), paceText(entry)].filter(Boolean).join(" · ")}
          </span>
          <span className="shrink-0">
            {dayLabel(goal.start_day)} a {dayLabel(goal.end_day)}
          </span>
        </div>
        {state.behind > 0 && !state.ended && (
          <p className="text-sm">
            {amountText(behindAmount(goal, state.behind), goal.unit)} para ir al día
          </p>
        )}
      </div>

      {goal.habit_id ? (
        <p className="flex items-center gap-2 border-t pt-4 text-sm text-fg-secondary">
          <GoalIcon entry={entry} className="size-4 shrink-0" />
          <span className="min-w-0 truncate">{habit?.name ?? "El hábito se eliminó"}</span>
        </p>
      ) : (
        <AddProgress goal={goal} />
      )}

      {log.length > 0 && (
        <ul aria-label="Avances" className="-mt-2 flex flex-col">
          {log.map((row) => (
            <li key={row.id} className="flex h-10 items-center gap-3 font-mono text-sm max-md:h-11">
              <span className="text-xs text-muted-foreground">{dayLabel(row.day)}</span>
              <span className="ml-auto tabular-nums">
                {row.amount > 0 && "+"}
                {amountText(row.amount, goal.unit)}
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Borrar ${amountText(row.amount, goal.unit)} del ${dayLabel(row.day)}`}
                title="Borrar"
                onClick={() => setDeleting(row)}
                className="text-muted-foreground hover:text-destructive max-md:size-11"
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDelete
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        what={
          deleting ? `${amountText(deleting.amount, goal.unit)}, ${dayLabel(deleting.day)}` : ""
        }
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </div>
  )
}

// Hacia arriba: con menos no alcanza. El tiempo ya se redondea al mostrarlo.
const behindAmount = (goal: Goal, behind: number) =>
  goal.unit === "time" ? behind : Math.ceil(behind)

function AddProgress({ goal }: { goal: Goal }) {
  const add = useAddProgress()
  const money = isMoney(goal.unit)
  const [amount, setAmount] = useState("")
  const [day, setDay] = useState(todayKey)
  const [sign, setSign] = useState<"in" | "out">("in")

  function submit(e: React.FormEvent) {
    e.preventDefault()
    add.mutate({
      id: crypto.randomUUID(),
      goal_id: goal.id,
      day,
      amount: Number(amount) * (sign === "out" ? -1 : 1),
    })
    setAmount("")
    setSign("in")
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 border-t pt-5">
      {money && (
        <ToggleGroup
          type="single"
          aria-label="Tipo"
          value={sign}
          onValueChange={(v) => v && setSign(v as typeof sign)}
          className="max-md:h-11"
        >
          <ToggleGroupItem value="in" className="max-md:h-9">
            Ahorro
          </ToggleGroupItem>
          <ToggleGroupItem value="out" className="max-md:h-9">
            Retiro
          </ToggleGroupItem>
        </ToggleGroup>
      )}
      <div className="flex gap-2 max-md:grid max-md:grid-cols-2">
        <Input
          type="number"
          inputMode="decimal"
          step="any"
          min={0.01}
          required
          autoFocus
          aria-label={money ? `Monto en ${goal.unit}` : "Cantidad"}
          placeholder={money ? goal.unit : "Cantidad"}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className={cn(CONTROL, "min-w-0 flex-1 font-mono text-sm")}
        />
        <Input
          type="date"
          required
          max={todayKey()}
          aria-label="Fecha"
          value={day}
          onChange={(e) => setDay(e.target.value)}
          className={cn(DATE, "md:w-40")}
        />
        <Button type="submit" className="h-9 max-md:col-span-2 max-md:h-11">
          Agregar
        </Button>
      </div>
    </form>
  )
}
