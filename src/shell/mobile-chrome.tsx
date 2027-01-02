import { useEffect, useRef, useState, type RefObject } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { Bot, House, LayoutList, Menu, Plus, Search } from "lucide-react"
import { cn } from "@/core/lib/utils"
import { useSnapshot } from "@/core/lib/snapshot"
import { dailyCompliance } from "@/core/store/derive"
import { SidebarTrigger } from "@/core/ui/sidebar"
import { currentSection, switchLine, type Section } from "@/shell/mobile-section"
import { DailyBars } from "@/review/review-stats"

// Chrome de mobile (md:hidden): barra pegada arriba + tab bar pegada abajo, en la zona del pulgar. En desktop no existe.
const TITLE: Record<Section, string> = {
  repaso: "Repaso",
  flashcards: "Flashcards",
  habitos: "Hábitos",
  "ver-luego": "Ver luego",
  fechas: "Suscripciones y fechas",
  metas: "Metas",
  inversiones: "Inversiones",
  notebooks: "Notebooks",
}

// La sección visible sale de las cabeceras [data-section] y de qué % de pantalla ocupan (mobile-section.ts).
function useSection(
  scroller: RefObject<HTMLElement | null>,
  bar: RefObject<HTMLElement | null>,
  home: boolean,
) {
  const [position, setPosition] = useState<{ section: Section; stuck: boolean }>({
    section: "repaso",
    stuck: false,
  })
  useEffect(() => {
    const main = scroller.current
    if (!main) return
    const calc = () => {
      let section: Section = "repaso"
      if (home) {
        const heads = [...main.querySelectorAll<HTMLElement>("[data-section]")].map((e) => ({
          section: e.dataset.section as Section,
          top: e.getBoundingClientRect().top,
        }))
        const barBottom = bar.current?.getBoundingClientRect().bottom ?? 0
        section = currentSection(heads, switchLine(barBottom, main.getBoundingClientRect().bottom))
      }
      const stuck = main.scrollTop > 4
      setPosition((prev) =>
        prev.section === section && prev.stuck === stuck ? prev : { section, stuck },
      )
    }
    calc()
    // En Hoy, el contenido carga async y cambia de alto: recalcular la sección visible.
    const ro = new ResizeObserver(calc)
    if (home) for (const child of main.children) ro.observe(child)
    main.addEventListener("scroll", calc, { passive: true })
    return () => {
      main.removeEventListener("scroll", calc)
      ro.disconnect()
    }
  }, [scroller, bar, home])
  return position
}

const BTN =
  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-pill text-muted-foreground transition-[color,scale] duration-150 ease-out active:scale-95 hover:text-foreground"

export function MobileBar({
  scroller,
  home,
  onHabits,
  onNewHabit,
  onNewNotebook,
}: {
  scroller: RefObject<HTMLElement | null>
  home: boolean
  onHabits: () => void
  onNewHabit: () => void
  onNewNotebook: () => void
}) {
  const bar = useRef<HTMLElement>(null)
  const { section, stuck } = useSection(scroller, bar, home)
  const { data: days = [] } = useSnapshot((s) => dailyCompliance(s))
  const arranging = useSearchParams()[0].has("arrange")
  return (
    <header
      ref={bar}
      className={cn(
        "sticky top-0 z-20 flex h-bar items-center gap-1 border-b bg-background/85 pt-safe-0 pr-[max(0.5rem,env(safe-area-inset-right))] pl-[max(0.5rem,env(safe-area-inset-left))] backdrop-blur transition-[border-color] duration-150 md:hidden",
        stuck ? "border-border" : "border-transparent",
      )}
    >
      {/* Slot para acciones de la pantalla (ej. la pastilla de notas del Notebook, por portal). */}
      {!home && <div id="mobile-bar-slot" className="ml-auto flex min-w-0 items-center" />}
      {home && arranging && (
        <span className="pl-2 text-xl font-semibold tracking-tight">Organizar</span>
      )}
      {home && !arranging && (
        <>
          <span
            key={section}
            className="animate-in pl-2 text-xl font-semibold tracking-tight duration-150 ease-out fade-in"
          >
            {TITLE[section]}
          </span>
          {/* Las acciones cambian con la sección: lo que se puede hacer es lo que tenés a la vista. */}
          <div className="ml-auto flex items-center">
            {section === "repaso" && (
              <span className="pr-3">
                <DailyBars days={days} />
              </span>
            )}
            {section === "habitos" && (
              <>
                <button
                  type="button"
                  className={BTN}
                  onClick={onHabits}
                  aria-label="Ver todos los hábitos"
                >
                  <LayoutList className="size-5" />
                </button>
                <button
                  type="button"
                  className={BTN}
                  onClick={onNewHabit}
                  aria-label="Nuevo hábito"
                >
                  <Plus className="size-5" />
                </button>
              </>
            )}
            {section === "notebooks" && (
              <button
                type="button"
                className={BTN}
                onClick={onNewNotebook}
                aria-label="Nuevo notebook"
              >
                <Plus className="size-5" />
              </button>
            )}
          </div>
        </>
      )}
    </header>
  )
}

const DOCK_ITEM =
  "flex h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground transition-[color,scale] duration-150 ease-out active:scale-95 [&_svg]:size-5 [&_svg]:stroke-[1.75]"
const DOCK_ON = "text-foreground [&_svg]:stroke-[2.25]"

export function MobileDock({
  scroller,
  home,
  onSearch,
  onAgent,
}: {
  scroller: RefObject<HTMLElement | null>
  home: boolean
  onSearch: () => void
  // Sin esto no hay ícono: en notebooks el Agente vive en la barra, junto a la pastilla de notas.
  onAgent?: () => void
}) {
  // Tab bar pegada al borde: ícono arriba, label abajo. El safe-area va como padding, no como hueco.
  return (
    <nav
      aria-label="Navegación"
      className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-background/85 pr-safe-0 pb-safe-0 pl-safe-0 backdrop-blur in-data-[editing]:hidden md:hidden"
    >
      {/* El menú vive en el dock y no arriba-izq: es la esquina más lejos del pulgar. */}
      {/* border-0: el borde de Button le suma 2px y desempareja las columnas. */}
      <SidebarTrigger className={cn(DOCK_ITEM, "border-0")} aria-label="Abrir menú">
        <Menu className="size-5" />
        Menú
      </SidebarTrigger>
      <Link
        to="/"
        aria-current={home ? "page" : undefined}
        // Ya en Hoy: "Inicio" sube al tope en vez de no hacer nada.
        onClick={() => home && scroller.current?.scrollTo({ top: 0, behavior: "smooth" })}
        className={cn(DOCK_ITEM, home && DOCK_ON)}
      >
        <House />
        Inicio
      </Link>
      <button type="button" onClick={onSearch} className={DOCK_ITEM}>
        <Search />
        Buscar
      </button>
      {onAgent && (
        <button type="button" onClick={onAgent} className={DOCK_ITEM}>
          <Bot />
          Agente
        </button>
      )}
    </nav>
  )
}
