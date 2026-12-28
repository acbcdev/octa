// Origen as the list, Panel's statement always open next to it. Starts on "Todo".
import { useState } from "react"
import { ChevronLeft } from "lucide-react"
import { useIsMobile } from "@/core/hooks/use-mobile"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Card } from "@/core/ui/card"
import { Skeleton } from "@/core/ui/skeleton"
import { useBook, type State } from "./data"
import { ALL, Overview } from "./origen"
import { Detail } from "./panel"
import { AddAsset, Header, Operations } from "./shared"

export function AlLado({ state }: { state: State }) {
  const book = useBook(state)
  const mobile = useIsMobile()
  // null = nothing chosen yet: "Todo" on desktop, the list on mobile.
  const [picked, setPicked] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const selected = picked ?? (mobile ? null : ALL)
  const row = book.rows.find((r) => r.symbol === selected)
  const beside = !mobile && (book.loading || book.rows.length > 0)
  const back = () => setPicked(null)
  useSafeHotkeys("escape", back, { enabled: picked !== null })

  const overview = (
    <Overview
      book={book}
      onOpen={setPicked}
      onAll={() => setPicked(ALL)}
      onAdd={() => setAdding(true)}
      compact={beside}
      selected={selected}
    />
  )
  const detail = selected && (
    <Card
      key={selected}
      className={cn(
        "gap-8 p-6 max-md:p-4",
        beside && "sticky top-6 max-h-[calc(100dvh-3rem)] overflow-y-auto",
      )}
    >
      {book.loading ? (
        <>
          <Skeleton className="h-7 w-40 shrink-0" />
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-5 w-full shrink-0" />
          ))}
        </>
      ) : (
        <>
          <Detail
            row={row}
            pos={row?.pos ?? book.total.pos}
            missing={row ? [] : book.total.missing}
          />
          <Operations book={book} rows={row ? [row] : book.rows} showSymbol={!row} />
        </>
      )}
    </Card>
  )

  return (
    <>
      <Header book={book} onAdd={() => setAdding(true)} />
      {beside ? (
        <div className="grid grid-cols-[20rem_minmax(0,1fr)] items-start gap-8">
          <div className="min-w-0">{overview}</div>
          {detail}
        </div>
      ) : detail && book.rows.length > 0 ? (
        <>
          <Button variant="ghost" onClick={back} className="mb-2 -ml-3 h-11">
            <ChevronLeft />
            Portafolio
          </Button>
          {detail}
        </>
      ) : (
        overview
      )}
      <AddAsset book={book} open={adding} onOpenChange={setAdding} onAdded={setPicked} />
    </>
  )
}
