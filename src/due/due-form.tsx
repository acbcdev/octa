import { useState, type FormEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Trash2 } from "lucide-react"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { todayKey } from "@/core/lib/day"
import { SNAPSHOT_KEY } from "@/core/lib/snapshot"
import { cn } from "@/core/lib/utils"
import {
  requestReminderPermission,
  syncDueReminders,
} from "@/core/native/notifications/reminder-scheduler"
import type { Snapshot } from "@/core/store/types"
import type { DueCycle, DueItem } from "@/core/types/database"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogHeader, DrialogTitle } from "@/core/ui/drialog"
import { Field, FieldLabel } from "@/core/ui/field"
import { Input } from "@/core/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/core/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import { CYCLES, DUE_CURRENCIES, nextDay } from "@/due/due"
import { useDeleteDue, useSaveDue } from "@/due/due.api"
import { primaryCurrency } from "@/investments/format"

const CONTROL = "h-9 max-md:h-11"
const KINDS = { subscription: "Suscripción", date: "Fecha" } as const
type Kind = keyof typeof KINDS

const NO_REMINDER = "none"
const REMINDERS: [string, string][] = [
  [NO_REMINDER, "Sin aviso"],
  ["0", "El mismo día"],
  ["1", "1 día antes"],
  ["3", "3 días antes"],
  ["7", "7 días antes"],
  ["15", "15 días antes"],
  ["30", "30 días antes"],
  ["60", "60 días antes"],
]
// Renovar un documento lleva semanas; cancelar una suscripción, un rato.
const DEFAULT_REMINDER: Record<Kind, string> = { subscription: "3", date: "30" }

export function DueForm({
  item,
  lastCurrency,
  onClose,
}: {
  item?: DueItem
  lastCurrency?: string
  onClose: () => void
}) {
  // Lo que se muestra es el próximo cobro, no el día guardado.
  const [shownDay] = useState(() => (item ? nextDay(item, todayKey()) : ""))
  const [form, setForm] = useState(() => ({
    kind: (item && !item.cycle ? "date" : "subscription") as Kind,
    name: item?.name ?? "",
    amount: item?.amount ? String(item.amount) : "",
    currency: item?.currency ?? lastCurrency ?? primaryCurrency().toUpperCase(),
    cycle: item?.cycle ?? ("month" as DueCycle),
    day: shownDay,
    // null = el de su tipo, hasta que se elija uno.
    remind: item ? String(item.remind_days ?? NO_REMINDER) : null,
  }))
  const [confirming, setConfirming] = useState(false)
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))
  const qc = useQueryClient()
  const save = useSaveDue()
  const remove = useDeleteDue()
  const subscription = form.kind === "subscription"
  const remind = form.remind ?? DEFAULT_REMINDER[form.kind]

  function submit(e: FormEvent) {
    e.preventDefault()
    const name = form.name.trim()
    if (!name) return
    const cycle = subscription ? form.cycle : null
    save.mutate({
      id: item?.id ?? crypto.randomUUID(),
      create: !item,
      name,
      // Sin tocar la fecha ni la frecuencia se conserva la original: un cobro del 31 que hoy cae el 28 sigue siendo del 31.
      day: item && form.day === shownDay && cycle === item.cycle ? item.day : form.day,
      cycle,
      amount: subscription ? Number(form.amount) : null,
      currency: subscription ? form.currency : null,
      remind_days: remind === NO_REMINDER ? null : Number(remind),
    })
    if (remind !== NO_REMINDER) {
      // Al guardar todavía podía faltar el permiso: con él recién dado, se programa ahora.
      void requestReminderPermission().then((permission) => {
        if (permission === "granted") void syncDueReminders(qc.getQueryData<Snapshot>(SNAPSHOT_KEY))
      })
    }
    onClose()
  }

  return (
    <Drialog open onOpenChange={(next) => !next && onClose()}>
      <DrialogContent aria-describedby={undefined} className="md:max-w-md">
        <DrialogHeader>
          <DrialogTitle>{item ? item.name : "Agregar"}</DrialogTitle>
        </DrialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4 max-md:px-4 max-md:pb-4">
          <ToggleGroup
            type="single"
            aria-label="Tipo"
            value={form.kind}
            onValueChange={(v) => v && set({ kind: v as Kind })}
            className="max-md:h-11"
          >
            {Object.entries(KINDS).map(([value, label]) => (
              <ToggleGroupItem key={value} value={value} className="max-md:h-9">
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Input
            aria-label="Nombre"
            required
            autoFocus={!item}
            autoComplete="off"
            placeholder={
              subscription ? "Netflix, gimnasio, arriendo" : "Pasaporte, seguro, garantía"
            }
            value={form.name}
            onChange={(e) => set({ name: e.target.value })}
            className={CONTROL}
          />
          <div className="grid grid-cols-2 gap-4 max-md:gap-3">
            {subscription && (
              <>
                <Field className="gap-1">
                  <FieldLabel htmlFor="due-amount">Monto</FieldLabel>
                  <Input
                    id="due-amount"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min={0.01}
                    required
                    value={form.amount}
                    onChange={(e) => set({ amount: e.target.value })}
                    className={cn(CONTROL, "font-mono text-sm")}
                  />
                </Field>
                <Choice
                  id="due-currency"
                  label="Moneda"
                  value={form.currency}
                  options={DUE_CURRENCIES.map((c) => [c, c])}
                  onChange={(currency) => set({ currency })}
                />
                <Choice
                  id="due-cycle"
                  label="Frecuencia"
                  value={form.cycle}
                  options={Object.entries(CYCLES)}
                  onChange={(cycle) => set({ cycle: cycle as DueCycle })}
                />
              </>
            )}
            <Field className="gap-1">
              <FieldLabel htmlFor="due-day">{subscription ? "Próximo cobro" : "Vence"}</FieldLabel>
              <Input
                id="due-day"
                type="date"
                required
                value={form.day}
                onChange={(e) => set({ day: e.target.value })}
                // En pantalla táctil todo el campo abre el calendario; con el ícono, el año se corta.
                className={cn(
                  CONTROL,
                  "font-mono text-sm max-md:[&::-webkit-calendar-picker-indicator]:hidden",
                )}
              />
            </Field>
            <Choice
              id="due-remind"
              // Sin la app de Android el aviso no llega: el nombre del campo lo dice.
              label="Aviso en el celular"
              value={remind}
              options={REMINDERS}
              onChange={(next) => set({ remind: next })}
              className={subscription ? "col-span-2" : undefined}
            />
          </div>
          <div className="flex items-center gap-2">
            <Button type="submit" className="max-md:h-11">
              Guardar
            </Button>
            <Button type="button" variant="ghost" onClick={onClose} className="max-md:h-11">
              Cancelar
            </Button>
            {item && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Borrar ${item.name}`}
                title="Borrar"
                onClick={() => setConfirming(true)}
                className="ml-auto hover:text-destructive max-md:size-11"
              >
                <Trash2 />
              </Button>
            )}
          </div>
        </form>
        {item && (
          <ConfirmDelete
            open={confirming}
            onOpenChange={setConfirming}
            what={item.name}
            onConfirm={() => {
              remove.mutate(item.id)
              onClose()
            }}
          />
        )}
      </DrialogContent>
    </Drialog>
  )
}

function Choice({
  id,
  label,
  value,
  options,
  onChange,
  className,
}: {
  id: string
  label: string
  value: string
  options: [string, string][]
  onChange: (value: string) => void
  className?: string
}) {
  return (
    <Field className={cn("gap-1", className)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="data-[size=default]:h-9 max-md:data-[size=default]:h-11">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {options.map(([v, text]) => (
            <SelectItem key={v} value={v}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}
