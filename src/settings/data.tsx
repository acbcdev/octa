import { CHATS_KEY } from "@/core/agent/chats"
import { setStored } from "@/core/hooks/use-stored"
import { useState } from "react"
import { AlertTriangle, Cloud, HardDrive } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/core/ui/button"
import { hasSupabaseEnv } from "@/core/lib/supabase"
import { store } from "@/core/store"
import { setStorageMode } from "@/core/store/mode"
import { cn } from "@/core/lib/utils"
import type { StorageMode } from "@/core/store/types"
import { exportBackup, inspectStorage } from "@/settings/data-backup"
import { Block, Group, Page, Row } from "@/settings/ui"

const MODES: {
  mode: StorageMode
  icon: typeof Cloud
  title: string
  detail: string
}[] = [
  {
    mode: "supabase",
    icon: Cloud,
    title: "Supabase",
    detail: "Postgres + auth. Los datos te siguen entre dispositivos.",
  },
  {
    mode: "local",
    icon: HardDrive,
    title: "Este navegador",
    detail: "Sin cuenta, sin red. Todo vive en localStorage de este navegador.",
  },
]

function StorageModes() {
  return (
    <section>
      <div className="flex flex-col gap-1">
        {MODES.map(({ mode, icon: Icon, title, detail }) => {
          const current = store.mode === mode
          const disabled = mode === "supabase" && !hasSupabaseEnv
          return (
            <button
              key={mode}
              type="button"
              disabled={current || disabled}
              onClick={() => setStorageMode(mode)}
              className={cn(
                "flex items-start gap-3 rounded-lg p-3 text-left transition-colors",
                current ? "bg-muted" : "hover:bg-accent",
                disabled && "cursor-not-allowed opacity-50 hover:bg-transparent",
              )}
            >
              <Icon className="mt-0.5 shrink-0" />
              <span className="flex flex-1 flex-col gap-0.5">
                <span className="flex items-center gap-2 text-sm font-medium">
                  {title}
                  {current && <span className="mono-dim">actual</span>}
                </span>
                <span className="text-sm text-muted-foreground">{detail}</span>
                {disabled && (
                  <span className="text-sm text-muted-foreground">
                    Falta configurar <code>VITE_SUPABASE_URL</code> en <code>.env</code>.
                  </span>
                )}
              </span>
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
                  current ? "border-foreground" : "border-border-strong/40",
                )}
              >
                {current && <span className="size-2 rounded-full bg-foreground" />}
              </span>
            </button>
          )
        })}
      </div>
      {store.mode === "local" && (
        <p className="mt-3 flex items-start gap-2 text-sm text-muted-foreground">
          <AlertTriangle className="mt-0.5 shrink-0" />
          Borrar los datos del navegador borra las notas. No hay copia en ningún lado.
        </p>
      )}
    </section>
  )
}

const kb = (b: number) => (b < 1024 ? `${b} B` : `${(b / 1024).toFixed(1)} KB`)

export function StoragePage() {
  const [usage, setUsage] = useState(() => inspectStorage(localStorage))
  const [confirm, setConfirm] = useState(false)
  return (
    <Page title="Almacenamiento">
      <Group
        title="Dónde se guardan los datos"
        desc="Los dos modos son excluyentes: no hay sync entre ellos. Cambiar recarga la app."
      >
        <Block>
          <StorageModes />
        </Block>
      </Group>
      <Group title="Este navegador" desc="localStorage tiene un tope de ~5 MB por origen.">
        {usage.rows.map((r) => (
          <Row key={r.label} label={r.label}>
            <span className="mono-dim">{kb(r.bytes)}</span>
          </Row>
        ))}
        <Row label="Total">
          <span className="mono-dim">{kb(usage.total)}</span>
        </Row>
      </Group>
      <Group title="Limpiar">
        <Row
          label="Borrar chats del Agente"
          desc="No toca notas, proveedores ni skills. No se puede deshacer."
        >
          {confirm ? (
            <span className="flex gap-2">
              <Button
                size="sm"
                variant="destructive"
                onClick={() => {
                  setStored(CHATS_KEY, null)
                  setUsage(inspectStorage(localStorage))
                  setConfirm(false)
                }}
              >
                Sí, borrar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                Cancelar
              </Button>
            </span>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setConfirm(true)}>
              Borrar chats
            </Button>
          )}
        </Row>
      </Group>
    </Page>
  )
}

export function ExportPage() {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle")
  const [n, setN] = useState<[number, number]>([0, 0])

  async function run() {
    setState("busy")
    setN([0, 0])
    let ok = false
    try {
      const out = await exportBackup(store, {
        onProgress: (done, total) => setN([done, total]),
      })
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }),
      )
      try {
        const a = document.createElement("a")
        a.href = url
        a.download = `octa-${out.exportedAt.slice(0, 10)}.json`
        a.click()
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000) // revocar ya mismo corta la descarga en algunos browsers
      }
      ok = true
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? `No se pudo exportar: ${error.message}`
          : "No se pudo exportar el respaldo",
      )
    } finally {
      setN([0, 0])
      setState(ok ? "done" : "idle")
    }
  }

  return (
    <Page
      title="Exportar"
      desc="Una copia tuya de todo. En modo «Este navegador» es la única que existe."
    >
      <Group>
        <Row label="Todo en JSON" desc="Notebooks, notas con su contenido, lecturas y hábitos.">
          <Button size="sm" disabled={state === "busy"} onClick={() => void run()}>
            {state === "busy"
              ? `Exportando ${n[0]}/${n[1]}…`
              : state === "done"
                ? "Descargar de nuevo"
                : "Descargar"}
          </Button>
        </Row>
      </Group>
    </Page>
  )
}
