import { useEffect, useRef, useState } from "react"
import { SmartphoneNfc } from "lucide-react"
import { toast } from "sonner"
import { openAppInfo, openWalletAccess, walletAccess } from "@/core/native/wallet"
import { Button } from "@/core/ui/button"

// Pide el acceso a las notificaciones, que Android sólo da desde sus ajustes. Sin APK, o ya conectado, no
// hay nada que mostrar.
export function WalletConnect() {
  const [access, setAccess] = useState<boolean | null>(null)
  // Fue a los ajustes y volvió sin el permiso: Android lo bloquea en apps instaladas desde un archivo.
  const [stuck, setStuck] = useState(false)
  const asked = useRef(false)

  useEffect(() => {
    let active = true
    const refresh = async () => {
      if (document.visibilityState !== "visible") return
      const next = await walletAccess().catch(() => null)
      if (!active) return
      setAccess(next)
      if (!asked.current) return
      if (next) {
        asked.current = false
        toast.success("Google Wallet conectado")
      }
      setStuck(next === false)
    }
    void refresh()
    const onVisibility = () => void refresh()
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      active = false
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [])

  if (access !== false) return null
  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="outline"
        block
        className="max-md:h-11"
        onClick={() => {
          asked.current = true
          void openWalletAccess()
        }}
      >
        <SmartphoneNfc />
        Conectar Google Wallet
      </Button>
      {stuck && (
        <div role="status" className="flex flex-col items-start gap-2 text-sm">
          <p className="text-muted-foreground">
            Si Android no te deja activarlo: abre la información de la app, toca “Permitir ajustes
            restringidos” (al final o en el menú ⋮) y vuelve a conectar.
          </p>
          <Button variant="secondary" className="max-md:h-11" onClick={() => void openAppInfo()}>
            Información de la app
          </Button>
        </div>
      )}
    </div>
  )
}
