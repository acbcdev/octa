import { useEffect, useMemo, useRef, useState } from "react"
import { Image as ImageIcon, Loader2, Search, Shuffle, Smile } from "lucide-react"
import { Button } from "@/core/ui/button"
import { Dropover, DropoverContent, DropoverTrigger } from "@/core/ui/dropover"
import { Kbd } from "@/core/ui/kbd"
import { ScrollArea } from "@/core/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/ui/tabs"
import { cn, MOD } from "@/core/lib/utils"
import { EMOJI_GROUPS, EMOJI_KEYWORDS, EMOJIS, TONES, TONEABLE } from "./emojis"
import { formatIcon, ICON_TINTS, parseIcon, TINT_DOTS, withIconTint } from "./icon-format"
import { ItemIcon } from "./item-icon"
import { PRESET_GROUPS, type PresetIcon } from "./preset-icons"
import { PRESET_KEYWORDS } from "./preset-keywords"
import { useIconUpload, type UploadStatus } from "./use-icon-upload"

// ── búsqueda ─────────────────────────────────────────────────────────────────

// Sin tildes ni mayúsculas: "termometro" encuentra "termómetro".
const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

// Índice armado una vez al cargar el módulo, no por tecla. Preset = nombre lucide partido
// ("TrendingUp" → "trending up") + keywords en español; emoji = el glifo + sus keywords. A
// todos se les suma el título de su grupo: "animal" o "comida" traen la categoría entera.
const SEARCH_INDEX = new Map<string, string>([
  ...PRESET_GROUPS.flatMap((g) =>
    g.icons.map(
      (n) =>
        [
          n,
          norm(`${n.replace(/(?<=[a-z0-9])(?=[A-Z])/g, " ")} ${PRESET_KEYWORDS[n]} ${g.label}`),
        ] as const,
    ),
  ),
  ...EMOJI_GROUPS.flatMap((g) =>
    g.emojis.map((e) => [e, `${e} ${norm(`${EMOJI_KEYWORDS[e]} ${g.label}`)}`] as const),
  ),
])

// Cada término del query tiene que aparecer (AND): "cafe taza" acota, no amplía.
const matches = (item: string, terms: string[]) => {
  const hay = SEARCH_INDEX.get(item) ?? ""
  return terms.every((t) => hay.includes(t))
}

// `q` normalizado ("" = sin búsqueda) lo usa el picker para ocultar el nav de categorías.
function useIconSearch(query: string) {
  const q = norm(query.trim())
  const presetGroups = useMemo(() => {
    const terms = q.split(/\s+/)
    return PRESET_GROUPS.map((g) => ({
      label: g.label,
      icon: g.icon,
      items: g.icons.filter((i) => matches(i, terms)),
    })).filter((g) => g.items.length > 0)
  }, [q])
  const emojiGroups = useMemo(() => {
    const terms = q.split(/\s+/)
    return EMOJI_GROUPS.map((g) => ({
      label: g.label,
      icon: g.icon,
      items: g.emojis.filter((e) => matches(e, terms)),
    })).filter((g) => g.items.length > 0)
  }, [q])
  return { q, presetGroups, emojiGroups }
}

// Texto del tooltip de cada celda.
const keywordsOf = (item: string) =>
  PRESET_KEYWORDS[item as keyof typeof PRESET_KEYWORDS] ?? EMOJI_KEYWORDS[item]

// ── navegación por grilla ────────────────────────────────────────────────────

// Flechas sobre la grilla agrupada. Izq/der recorren la lista plana; arriba/abajo saltan una
// fila respetando la columna, y al cruzar de grupo caen en la misma columna del grupo vecino
// (o en su último ítem si esa fila es corta) — con índice plano ± cols se desalinearía, porque
// cada grupo arranca fila nueva.
function stepGrid(sizes: number[], i: number, key: string, cols: number) {
  const total = sizes.reduce((a, b) => a + b, 0)
  if (key === "ArrowLeft") return Math.max(i - 1, 0)
  if (key === "ArrowRight") return Math.min(i + 1, total - 1)
  let g = 0
  let start = 0
  while (i >= start + sizes[g]) start += sizes[g++]
  const j = i - start
  const col = j % cols
  if (key === "ArrowDown") {
    if (j + cols < sizes[g]) return i + cols
    // Fila corta debajo dentro del mismo grupo: su último ítem.
    if (Math.floor(j / cols) < Math.floor((sizes[g] - 1) / cols)) return start + sizes[g] - 1
    if (g + 1 < sizes.length) return start + sizes[g] + Math.min(col, sizes[g + 1] - 1)
    return i
  }
  if (key === "ArrowUp") {
    if (j >= cols) return i - cols
    if (g === 0) return i
    const prev = sizes[g - 1]
    const lastRow = Math.floor((prev - 1) / cols) * cols
    return start - prev + Math.min(lastRow + col, prev - 1)
  }
  return i
}

// ── subcomponentes privados ──────────────────────────────────────────────────

type Group = { label: string; icon: string; items: string[] }
type GridProps = {
  groups: Group[]
  selected: (item: string) => boolean
  onPick: (item: string) => void
  render: (item: string) => React.ReactNode
  nav: boolean
  cursor: number | null // índice plano (todos los grupos en fila) de la celda marcada por teclado
}

// Pestaña con secciones (título = texto pelado, sin fondo). Celdas fijas (min-content) pegadas
// al start: los íconos van cuerpo a cuerpo, sin estirarse por el ancho del popover — por eso
// 10 columnas × 36px ≈ el ancho útil de w-96 y no queda más gap que el gap-0 del grid. En
// desktop el scroller recorta con h-80 (popover bajo) y el header con pestañas y buscador
// quedan fijos; en mobile el drawer manda el alto.
// El estado vive en <Grid>, ADENTRO del TabsContent: Radix desmonta la pestaña inactiva, así
// que cada vez que se abre arranca con el scroll en 0 y el nav en el primer grupo.
function GroupedGrid({ value, ...props }: GridProps & { value: string }) {
  return (
    <TabsContent value={value} className="flex min-h-0 flex-1 flex-col p-1">
      <Grid {...props} />
    </TabsContent>
  )
}

function Grid({ groups, selected, onPick, render, nav, cursor }: GridProps) {
  const root = useRef<HTMLDivElement>(null)

  // La celda marcada sigue visible al navegar con flechas (jsdom no tiene scrollIntoView).
  useEffect(() => {
    root.current?.querySelector("[data-active]")?.scrollIntoView?.({ block: "nearest" })
  }, [cursor])
  const [active, setActive] = useState(groups[0]?.label)
  // scrollTop destino de un click en el nav: mientras el smooth scroll pasa por los grupos del
  // medio el spy no los marca (si no, el activo parpadea). Se libera al llegar.
  const jump = useRef<number | null>(null)

  const viewport = () =>
    root.current?.querySelector<HTMLElement>("[data-slot=scroll-area-viewport]")

  // Scroll-spy: activo = último título que pasó el primer tercio del viewport (con el borde de
  // arriba exacto se marcaba tarde: el grupo siguiente ya llenaba la vista). Al fondo gana el
  // último grupo — los cortos del final nunca llegan arriba.
  function spy() {
    const el = viewport()
    if (!el) return
    if (jump.current !== null) {
      if (Math.abs(el.scrollTop - jump.current) > 1) return
      jump.current = null
      return // el activo ya lo fijó go()
    }
    const top = el.getBoundingClientRect().top + el.clientHeight / 3
    const bottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 2
    let current = groups[0]?.label
    for (const node of el.querySelectorAll<HTMLElement>("[data-group]"))
      if (node.getBoundingClientRect().top <= top) current = node.dataset.group!
    if (bottom) current = groups.at(-1)?.label ?? current
    setActive(current)
  }

  function go(label: string) {
    const el = viewport()
    const section = el?.querySelector<HTMLElement>(`[data-group="${CSS.escape(label)}"]`)
    if (!el || !section) return
    const target = Math.min(
      section.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop,
      el.scrollHeight - el.clientHeight,
    )
    // Sin desplazamiento no hay evento scroll que libere el lock: solo se bloquea si se mueve.
    jump.current = Math.abs(target - el.scrollTop) > 1 ? target : null
    el.scrollTo({ top: target, behavior: "smooth" })
    setActive(label)
  }

  return (
    <div ref={root} className="flex min-h-0 flex-1 flex-col">
      {/* Alto explícito en desktop (h-80): en un popover de alto auto, flex-1 no define altura
          y el contenido del ScrollArea se sale del contenedor. En mobile el drawer sí da la
          cadena de flex-1 + min-h-0 que hace definite el alto.
          scroll no burbujea pero sí se captura: onScrollCapture en el Root oye al Viewport sin
          addEventListener. Rueda/touch sueltan el lock de un salto en curso. */}
      <ScrollArea
        className="min-h-0 flex-1 md:h-80 md:flex-none"
        onScrollCapture={spy}
        onWheel={() => (jump.current = null)}
        onTouchStart={() => (jump.current = null)}
      >
        {groups.map((g, gi) => (
          <div key={g.label}>
            <div
              data-group={g.label}
              className="px-1 pt-2 pb-1 text-xs font-medium text-muted-foreground"
            >
              {g.label}
            </div>
            <div className="grid grid-cols-[repeat(7,min-content)] justify-start gap-0 max-md:gap-1 md:grid-cols-[repeat(10,min-content)]">
              {g.items.map((item, j) => (
                <IconButton
                  key={item}
                  label={item}
                  title={keywordsOf(item)}
                  active={cursor === offset(groups, gi) + j}
                  selected={selected(item)}
                  onClick={() => onPick(item)}
                >
                  {render(item)}
                </IconButton>
              ))}
            </div>
          </div>
        ))}
        {groups.length === 0 && (
          <p className="py-10 text-center text-sm text-muted-foreground">Sin resultados</p>
        )}
      </ScrollArea>

      {/* Nav de categorías: un ícono lucide por grupo, salta al grupo dentro del scroll de
          arriba. Se oculta mientras se busca (los grupos filtrados no son navegables). */}
      {nav && groups.length > 1 && (
        <nav className="mt-1 flex gap-0.5 overflow-x-auto border-t p-1" aria-label="Categorías">
          {groups.map((g) => (
            <Button
              key={g.label}
              type="button"
              variant="ghost"
              size="icon-sm"
              title={g.label}
              aria-label={g.label}
              aria-current={active === g.label ? "true" : undefined}
              className={cn(
                "shrink-0 text-muted-foreground",
                active === g.label && "bg-muted text-foreground",
              )}
              onClick={() => go(g.label)}
            >
              <ItemIcon
                icon={formatIcon({ kind: "lucide", name: g.icon as PresetIcon })}
                className="size-4"
              />
            </Button>
          ))}
        </nav>
      )}
    </div>
  )
}

const offset = (groups: Group[], gi: number) =>
  groups.slice(0, gi).reduce((n, g) => n + g.items.length, 0)

function IconButton({
  label,
  title,
  active,
  selected,
  onClick,
  children,
}: {
  label: string
  title?: string
  active: boolean
  selected: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      title={title}
      aria-pressed={selected}
      data-active={active || undefined}
      // rounded-lg y no el rounded-full del Button: el emoji llena casi todo el círculo y le
      // tapa el borde — con esquinas el fondo asoma alrededor del glifo y se lee como celda.
      // Elegido = fondo + anillo interno; bg-muted solo no contrasta contra bg-popover.
      className={cn(
        "rounded-lg hover:bg-foreground/8 max-md:size-11 md:size-9",
        selected && "bg-foreground/10 text-foreground ring-1 ring-foreground/20 ring-inset",
        // Marcada por teclado: mismo fill que el ítem seleccionado del command palette, sin
        // anillo (el foco real sigue en el buscador para poder seguir tipeando).
        active && "bg-foreground/9 text-foreground",
      )}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

// `preventDefault` en dragOver es lo único que hace la zona soltable: sin eso el browser abre la
// imagen en la pestaña. En mobile el botón crece para llenar el alto del drawer (max-md:flex-1).
function IconUploadZone({
  status,
  onClick,
  onDragging,
  onFile,
}: {
  status: UploadStatus
  onClick: () => void
  onDragging: (on: boolean) => void
  onFile: (f: File | undefined) => void
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      disabled={status === "uploading"}
      className={cn(
        "w-full gap-2 rounded-xl border border-dashed text-base transition-colors md:h-32 max-md:flex-1",
        status === "dragging"
          ? "border-ring bg-muted text-foreground"
          : "border-border bg-muted/40 text-muted-foreground",
      )}
      onClick={onClick}
      onDragOver={(e) => {
        e.preventDefault()
        onDragging(true)
      }}
      onDragLeave={() => onDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        onDragging(false)
        onFile(e.dataTransfer.files[0])
      }}
    >
      {status === "uploading" ? <Loader2 className="animate-spin" /> : <ImageIcon />}
      {status === "uploading"
        ? "Subiendo…"
        : status === "dragging"
          ? "Soltá acá"
          : "Subir una imagen"}
    </Button>
  )
}

function iconAppearance(icon: string | null, onChange: (icon: string) => void) {
  const parsed = parseIcon(icon)
  // Tono de piel actual del emoji elegido (−1 = sin tono / no aplica).
  const toneIndex = parsed.kind === "emoji" ? TONES.findIndex((t) => parsed.value.endsWith(t)) : -1
  const toneBase =
    parsed.kind === "emoji"
      ? toneIndex >= 0
        ? parsed.value.slice(0, parsed.value.length - TONES[toneIndex].length)
        : parsed.value
      : null

  // Cicla el tono de piel del emoji elegido; inerte si no hay emoji toneable elegido.
  function cycleTone() {
    if (!toneBase || !TONEABLE.has(toneBase)) return
    onChange(toneBase + TONES[(toneIndex + 1) % TONES.length])
  }

  // Cicla el tinte preset del ícono lucide elegido (tinte vacío → primer color → … → vacío).
  const tintIndex = parsed.kind === "lucide" && parsed.tint ? ICON_TINTS.indexOf(parsed.tint) : -1
  function cycleTint() {
    if (parsed.kind !== "lucide") return
    const next = ICON_TINTS[(tintIndex + 1) % (ICON_TINTS.length + 1)]
    const formatted = withIconTint(icon, next)
    if (formatted) onChange(formatted)
  }

  return { parsed, toneIndex, toneBase, cycleTone, tintIndex, cycleTint }
}

// ── IconPicker ───────────────────────────────────────────────────────────────

// Popover a lo Notion en desktop, drawer en mobile (Dropover): el trigger es el icono actual y
// adentro van las dos fuentes (presets / imagen propia) en pestañas, más Eliminar. Elegir cierra —
// es un paso del form, no una pantalla.
export function IconPicker({
  icon,
  onChange,
  className,
}: {
  icon: string | null
  onChange: (v: string | null) => void
  className?: string
}) {
  const file = useRef<HTMLInputElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState("iconos")
  const [query, setQuery] = useState("")
  const { q, presetGroups, emojiGroups } = useIconSearch(query)
  // Celda marcada con flechas; null = nadie. Con búsqueda la primera queda marcada sola, así
  // tipear + Enter elige el primer resultado.
  const [active, setActive] = useState<number | null>(null)
  const groups = tab === "iconos" ? presetGroups : emojiGroups
  const marked = active ?? (q ? 0 : null)

  function pickItem(item: string) {
    set(tab === "iconos" ? formatIcon({ kind: "lucide", name: item as PresetIcon }) : item)
  }

  function onSearchKey(e: React.KeyboardEvent) {
    const sizes = groups.map((g) => g.items.length)
    if (!sizes.length) return
    if (e.key === "Enter") {
      e.preventDefault()
      pickItem(groups.flatMap((g) => g.items)[marked ?? 0])
      return
    }
    if (!e.key.startsWith("Arrow")) return
    // Izq/der mueven el caret mientras se tipea; recién navegan si ya se bajó a la grilla.
    if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && active === null && query) return
    e.preventDefault()
    const cols = matchMedia("(min-width: 48rem)").matches ? 10 : 7
    setActive(marked === null ? 0 : stepGrid(sizes, marked, e.key, cols))
  }

  function set(v: string | null) {
    onChange(v)
    setOpen(false)
  }

  const { parsed, toneIndex, toneBase, cycleTone, tintIndex, cycleTint } = iconAppearance(
    icon,
    onChange,
  )

  // Elige uno al azar de la lista de la pestaña (si hay búsqueda, de lo filtrado; si no queda
  // nada, de la lista completa). Aplica directo sin cerrar el popover — es prueba y error.
  function randomPick() {
    const filtered = (tab === "iconos" ? presetGroups : emojiGroups).flatMap((g) => g.items)
    const list = filtered.length
      ? filtered
      : tab === "iconos"
        ? PRESET_GROUPS.flatMap((g) => g.icons)
        : EMOJIS
    let v = list[Math.floor(Math.random() * list.length)]
    if (tab === "iconos") {
      const tint = parsed.kind === "lucide" ? parsed.tint : undefined
      v = formatIcon({ kind: "lucide", name: v as PresetIcon, tint })!
    } else if (TONEABLE.has(v) && toneIndex >= 0) {
      v += TONES[toneIndex] // el random respeta el tono elegido
    }
    onChange(v) // sin setOpen(false): es para probar, no para decidir
  }

  const { status, setDragging, upload } = useIconUpload(set)

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = "" // sin esto, reelegir el mismo archivo no dispara change
    upload(f)
  }

  return (
    <Dropover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) {
          setQuery("") // el buscador arranca limpio en cada apertura
          setActive(null)
        }
      }}
    >
      <DropoverTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="icon"
          aria-label="Icono del notebook"
          className={cn("size-10 text-muted-foreground", className)}
        >
          {icon ? (
            <ItemIcon icon={icon} className="size-6.5 text-2xl leading-none" />
          ) : (
            <Smile className="size-5.5" />
          )}
        </Button>
      </DropoverTrigger>

      {/* Pegar cuelga del popover/drawer entero, no del tab: el foco queda adentro al abrir, así
          que ⌘V funciona desde cualquier pestaña sin tener que ir hasta el dropzone. */}
      <DropoverContent
        title="Ícono del notebook"
        className="md:w-96 gap-0 p-0 max-md:min-h-[300px]"
        // Fuera de Subir, pegar sin archivo es texto para el buscador: no es un error.
        onPaste={(e) => {
          const f = e.clipboardData.files[0]
          if (f || tab === "subir") upload(f)
        }}
        // Abrir = tipear: el foco va al buscador en vez de a la primera pestaña (que además
        // mostraba su ring). En mobile no — subiría el teclado tapando el drawer.
        onOpenAutoFocus={(e) => {
          if (!matchMedia("(min-width: 48rem)").matches) return
          e.preventDefault()
          search.current?.focus()
        }}
      >
        <Tabs
          value={tab}
          onValueChange={(t) => {
            setTab(t)
            setActive(null)
          }}
          className="min-h-0 max-md:flex-1 gap-0"
        >
          {/* El borde del header hace de riel del subrayado de la pestaña activa. */}
          <div className="flex items-center border-b px-1.5">
            <TabsList variant="line">
              <TabsTrigger value="iconos">Íconos</TabsTrigger>
              <TabsTrigger value="emojis">Emojis</TabsTrigger>
              <TabsTrigger value="subir">Subir</TabsTrigger>
            </TabsList>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={!icon}
              className="ml-auto text-muted-foreground"
              onClick={() => set(null)}
            >
              Eliminar
            </Button>
          </div>

          {/* Buscador compartido por las dos pestañas de elección (Subir no filtra nada), con
              las dos utilidades al lado: dado (random, aplica sin cerrar) y color — Palette
              cicla tintes presets de íconos lucide, la mano cicla el tono de piel del emoji. */}
          {tab !== "subir" && (
            <div className="flex items-center gap-1 px-2 py-1.5">
              {/* Mismo buscador pill que el del toolbar de notebooks: el label entero es el
                  target y el anillo se aclara con focus-within, sin el ring grueso del Input. */}
              <label className="chip flex min-w-0 flex-1 items-center gap-2 px-3 shadow-none transition-shadow focus-within:ring-border-strong">
                <Search className="size-3.5 shrink-0 text-muted-foreground" />
                <input
                  ref={search}
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value)
                    setActive(null)
                  }}
                  onKeyDown={onSearchKey}
                  placeholder={tab === "iconos" ? "Buscar ícono…" : "Buscar emoji…"}
                  aria-label="Buscar icono o emoji"
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground max-md:text-md [&::-webkit-search-cancel-button]:hidden"
                />
              </label>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Elegir uno al azar"
                className="shrink-0 text-muted-foreground"
                onClick={randomPick}
              >
                <Shuffle />
              </Button>
              {tab === "iconos" ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Cambiar color del ícono"
                  disabled={parsed.kind !== "lucide"}
                  className="shrink-0 text-muted-foreground"
                  onClick={cycleTint}
                >
                  {/* Dot del tinte actual: bg-current = el gris con el que se ve el ícono sin
                      tinte; con tinte la clase bg-* pisa y muestra el color real. */}
                  <span
                    className={cn(
                      "size-3.5 rounded-dot bg-current",
                      tintIndex >= 0 && TINT_DOTS[tintIndex],
                    )}
                  />
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Cambiar tono de piel del emoji"
                  disabled={!toneBase || !TONEABLE.has(toneBase)}
                  className="shrink-0"
                  onClick={cycleTone}
                >
                  <span className="text-base leading-none">
                    🖐{toneIndex >= 0 ? TONES[toneIndex] : ""}
                  </span>
                </Button>
              )}
            </div>
          )}

          {/* Íconos lucide agrupados por PRESET_GROUPS; el emoji va por EMOJI_GROUPS. En los dos
              tabs el buscador filtra dentro de cada grupo y corta los vacíos. */}
          <GroupedGrid
            value="iconos"
            nav={q === ""}
            groups={presetGroups}
            cursor={tab === "iconos" ? marked : null}
            selected={(n) => parsed.kind === "lucide" && parsed.name === n}
            onPick={(n) => set(formatIcon({ kind: "lucide", name: n as PresetIcon }))}
            render={(n) => (
              <ItemIcon
                icon={formatIcon({ kind: "lucide", name: n as PresetIcon })}
                className="size-5 max-md:size-6"
              />
            )}
          />

          {/* El emoji se guarda crudo (no 'lucide:' ni URL): ItemIcon lo dibuja como texto,
              igual que los íconos que llegan del import de Notion. La caja fija de 24px centrada
              es lo que alinea los emojis entre sí: los glifos varían de ancho y sueltos hacen
              columnas desprolijas. */}
          <GroupedGrid
            value="emojis"
            nav={q === ""}
            groups={emojiGroups}
            cursor={tab === "emojis" ? marked : null}
            selected={(e) => parsed.kind === "emoji" && parsed.value === e}
            onPick={(e) => set(e)}
            render={(emoji) => (
              <span className="grid size-7 place-items-center text-xl leading-none max-md:size-8 max-md:text-2xl">
                {emoji}
              </span>
            )}
          />

          {/* max-md:flex-col: en mobile el botón crece para llenar el alto del drawer (heredado
              de Tabs/TabsContent, ambos flex-1) en vez de quedar chico con hueco vacío debajo. */}
          <TabsContent value="subir" className="p-2.5 max-md:flex max-md:flex-col">
            <IconUploadZone
              status={status}
              onClick={() => file.current?.click()}
              onDragging={setDragging}
              onFile={upload}
            />
            <p className="mt-2 text-center text-xs text-muted-foreground">
              o soltala acá · <Kbd>{MOD}</Kbd>+<Kbd>V</Kbd> para pegarla
            </p>
          </TabsContent>
        </Tabs>
      </DropoverContent>

      {/* Fuera del popover a propósito: si estuviera adentro, cerrarlo desmontaría el input y
          mataría el `change` del archivo elegido. El tipo y el peso los valida el bucket
          (migración 0004); `accept` solo filtra el picker del SO. */}
      <input
        ref={file}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
        className="hidden"
        onChange={pick}
      />
    </Dropover>
  )
}
