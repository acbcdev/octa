// shadcn's Calendar trimmed to single-date selection. `shadcn add calendar` also overwrites button.tsx.
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react"
import { DayPicker, type DropdownProps } from "react-day-picker"
import { es } from "react-day-picker/locale"
import { cn } from "@/core/lib/utils"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/core/ui/select"

const NAV =
  "flex size-7 cursor-pointer items-center justify-center rounded-pill text-muted-foreground outline-none hover:bg-foreground/6 focus-visible:ring-3 focus-visible:ring-ring/50 aria-disabled:opacity-40"

const CHEVRONS = { left: ChevronLeft, right: ChevronRight, up: ChevronDown, down: ChevronDown }

// Month and year use the app's Select instead of the native one.
function Dropdown({ options, value, onChange, "aria-label": label }: DropdownProps) {
  return (
    <Select
      value={String(value)}
      onValueChange={(next) =>
        onChange?.({ target: { value: next } } as React.ChangeEvent<HTMLSelectElement>)
      }
    >
      <SelectTrigger
        size="sm"
        aria-label={label}
        className="gap-1 border-0 px-2 capitalize hover:bg-foreground/6 dark:bg-transparent dark:hover:bg-foreground/6"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" className="max-h-60">
        {options?.map((o) => (
          <SelectItem
            key={o.value}
            value={String(o.value)}
            disabled={o.disabled}
            className="capitalize"
          >
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

const COMPONENTS: React.ComponentProps<typeof DayPicker>["components"] = {
  Dropdown,
  Chevron: ({ orientation = "down" }) => {
    const Icon = CHEVRONS[orientation]
    return <Icon className="size-4" />
  },
}

function Calendar({ className, ...props }: React.ComponentProps<typeof DayPicker>) {
  return (
    <DayPicker
      locale={es}
      showOutsideDays
      fixedWeeks
      className={cn("w-full p-1", className)}
      classNames={{
        months: "relative",
        month: "flex flex-col gap-2",
        // The bar spans the caption: only its arrows may take the pointer.
        nav: "pointer-events-none absolute inset-x-0 top-0 flex justify-between *:pointer-events-auto",
        button_previous: NAV,
        button_next: NAV,
        month_caption: "flex h-7 items-center justify-center",
        dropdowns: "flex",
        month_grid: "w-full table-fixed border-collapse",
        weekday: "size-9 text-xs font-normal text-muted-foreground",
        day: "p-0 text-center",
        day_button:
          "mx-auto size-9 cursor-pointer rounded-pill font-mono text-xs outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default disabled:hover:bg-transparent",
        today: "font-bold",
        selected: "*:bg-primary *:text-primary-foreground *:hover:bg-primary",
        outside: "text-muted-foreground",
        disabled: "text-muted-foreground opacity-40",
        hidden: "invisible",
      }}
      components={COMPONENTS}
      {...props}
    />
  )
}

export { Calendar }
