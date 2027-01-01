import { useId, useState, type KeyboardEvent } from "react"
import { Bookmark } from "lucide-react"
import { toast } from "sonner"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { SectionEmpty } from "@/core/components/section-empty"
import { forceLoading, useSaveSample } from "@/core/lib/sample"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogTitle } from "@/core/ui/drialog"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import type { SavedItem } from "@/core/types/database"
import { savedName, textParts } from "@/saved/links"
import { SAVED_SHOWN, useDeleteSaved, useSaved, useSetSeen } from "@/saved/saved.api"
import { SavedCard } from "@/saved/saved-card"
import { SavedComposer } from "@/saved/saved-composer"
import { SavedSkeleton } from "@/shell/skeletons"

// Enter y las flechas son de la card de Repaso: con el foco en esta sección, no.
function keepKeys(e: KeyboardEvent) {
  if (["ArrowLeft", "ArrowRight", "Enter"].includes(e.key)) e.stopPropagation()
}

// Ver luego en Hoy: guardar algo y tenerlo a la vista hasta verlo.
export function Saved() {
  const headingId = useId()
  const { data } = useSaved()
  const setSeen = useSetSeen()
  const del = useDeleteSaved()
  const [tab, setTab] = useState<"pending" | "seen">("pending")
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState<SavedItem | null>(null)
  const [deleting, setDeleting] = useState<SavedItem | null>(null)
  useSaveSample(!!data, { saved: data?.pending.length ?? 0 })
  if (!data || forceLoading()) return <SavedSkeleton />

  // Sin vistos no hay pestañas: la lista vuelve sola a los pendientes.
  const view = data.seen.length > 0 ? tab : "pending"
  const items = data[view]
  const shown = all ? items : items.slice(0, SAVED_SHOWN)

  function toggleSeen({ id, seen_at }: SavedItem) {
    setSeen.mutate({ id, seen_at: seen_at ? null : new Date().toISOString() })
    if (seen_at) return
    toast.success("Visto", {
      action: { label: "Deshacer", onClick: () => setSeen.mutate({ id, seen_at: null }) },
    })
  }

  return (
    <section aria-labelledby={headingId} onKeyDown={keepKeys} className="mb-8">
      <div data-section="ver-luego" className="mb-4 flex min-h-8 items-center gap-3">
        <h2 id={headingId} className="text-xl font-semibold tracking-tight">
          Ver luego
        </h2>
        {data.pending.length > 0 && <span className="mono-dim">{data.pending.length}</span>}
        {data.seen.length > 0 && (
          <ToggleGroup
            type="single"
            value={view}
            onValueChange={(next) => {
              if (!next) return
              setTab(next as typeof tab)
              setAll(false)
            }}
            aria-label="Mostrar"
            className="ml-auto max-md:h-10"
          >
            <ToggleGroupItem value="pending" className="max-md:h-8">
              Pendientes
            </ToggleGroupItem>
            <ToggleGroupItem value="seen" className="max-md:h-8">
              Vistos
            </ToggleGroupItem>
          </ToggleGroup>
        )}
      </div>

      <SavedComposer onSaved={() => setTab("pending")} />

      {items.length === 0 ? (
        <SectionEmpty icon={<Bookmark />} title="Nada por ver." className="mt-3" />
      ) : (
        <ul className="mt-3 grid grid-cols-1 gap-3 @min-[640px]:grid-cols-2 @min-[920px]:grid-cols-3">
          {shown.map((item) => (
            <li key={item.id} className="min-w-0">
              <SavedCard
                item={item}
                onOpen={() => setOpen(item)}
                onSeen={() => toggleSeen(item)}
                onDelete={() => setDeleting(item)}
              />
            </li>
          ))}
        </ul>
      )}
      {items.length > shown.length && (
        <div className="mt-3 flex justify-center">
          <Button variant="ghost" onClick={() => setAll(true)} className="max-md:h-10">
            Ver {items.length - shown.length} más
          </Button>
        </div>
      )}

      {open && (
        <Detail
          item={open}
          onClose={() => setOpen(null)}
          onSeen={() => {
            toggleSeen(open)
            setOpen(null)
          }}
        />
      )}
      <ConfirmDelete
        open={deleting !== null}
        onOpenChange={(next) => !next && setDeleting(null)}
        what={deleting ? savedName(deleting) : ""}
        onConfirm={() => deleting && del.mutate(deleting.id)}
      />
    </section>
  )
}

// Una imagen o un texto, enteros. Los links del texto se pueden abrir.
function Detail({
  item,
  onClose,
  onSeen,
}: {
  item: SavedItem
  onClose: () => void
  onSeen: () => void
}) {
  return (
    <Drialog open onOpenChange={(next) => !next && onClose()}>
      <DrialogContent
        aria-describedby={undefined}
        className="flex flex-col gap-0 p-0 max-md:max-h-[85dvh] md:w-auto md:max-w-3xl md:min-w-md"
      >
        <DrialogTitle className="sr-only">{savedName(item)}</DrialogTitle>
        <div className="min-h-0 flex-1 overflow-y-auto p-6 max-md:p-4 md:pt-12">
          {item.image && (
            <img src={item.image} alt="" className="mx-auto h-auto max-w-full rounded-lg" />
          )}
          {item.text && (
            <p className="text-base leading-relaxed wrap-anywhere whitespace-pre-wrap not-first:mt-4">
              {textParts(item.text).map((part, i) =>
                part.href ? (
                  <a
                    key={i}
                    href={part.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground"
                  >
                    {part.text}
                  </a>
                ) : (
                  part.text
                ),
              )}
            </p>
          )}
        </div>
        <div className="flex justify-end border-t p-4">
          <Button variant="secondary" block onClick={onSeen}>
            {item.seen_at ? "Volver a pendientes" : "Marcar como visto"}
          </Button>
        </div>
      </DrialogContent>
    </Drialog>
  )
}
