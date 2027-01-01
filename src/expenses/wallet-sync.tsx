import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { SNAPSHOT_KEY } from "@/core/lib/snapshot"
import { useLatest } from "@/core/hooks/use-latest"
import { onWalletNotice, removeWalletNotices, walletNotices } from "@/core/native/wallet"
import { store } from "@/core/store"
import type { Snapshot } from "@/core/store/types"
import { money } from "@/expenses/format"
import { toMovement, type Captured } from "@/expenses/wallet"
import { ROUTES } from "@/routes"

// Guarda como Movimientos los pagos que esperan en el teléfono y devuelve los nuevos. Lo que no se pudo
// guardar (sin red) y lo que no se entendió se queda ahí: se vuelve a intentar, también con una versión
// de octa que lo lea mejor.
export async function captureWallet(
  snap: Pick<Snapshot, "accounts" | "movements">,
): Promise<Captured[]> {
  const known = new Set(snap.movements.map((m) => m.capture_key))
  const added: Captured[] = []
  const done: string[] = []
  try {
    for (const notice of await walletNotices()) {
      if (!known.has(notice.key)) {
        const movement = toMovement(notice, snap)
        if (!movement) continue
        if (await store.save("movements", movement, { create: true })) added.push(movement)
      }
      done.push(notice.key)
    }
  } catch {
    // Se reintenta al volver a la app o al recargar los datos.
  }
  if (done.length > 0) await removeWalletNotices(done)
  return added
}

// Sólo en el APK (native-shell.tsx).
export function WalletSync() {
  const qc = useQueryClient()
  const navigate = useLatest(useNavigate())

  useEffect(() => {
    let running = false
    let again = false
    const sync = async () => {
      const snap = qc.getQueryData<Snapshot>(SNAPSHOT_KEY)
      if (!snap || document.visibilityState !== "visible") return
      if (running) {
        again = true
        return
      }
      running = true
      const added = await captureWallet(snap).catch((): Captured[] => [])
      running = false
      if (added.length > 0) {
        void qc.invalidateQueries({ queryKey: SNAPSHOT_KEY })
        const [first] = added
        toast.success(
          added.length === 1
            ? `${first.description} · ${money(first.amount, first.currency)}`
            : `${added.length} pagos de Google Wallet`,
          { action: { label: "Ver", onClick: () => navigate.current(ROUTES.expenses) } },
        )
      }
      if (again) {
        again = false
        void sync()
      }
    }

    void sync()
    const stopNotices = onWalletNotice(() => void sync())
    const stopCache = qc.getQueryCache().subscribe((event) => {
      if (
        event.type === "updated" &&
        event.action.type === "success" &&
        event.query.queryKey[0] === SNAPSHOT_KEY[0]
      )
        void sync()
    })
    const onVisibility = () => void sync()
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      stopNotices()
      stopCache()
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [qc, navigate])

  return null
}
