import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { isNative } from "@/core/native/platform"
import { SNAPSHOT_KEY } from "@/core/lib/snapshot"
import type { Snapshot } from "@/core/store/types"
import { collectWidgetIconKeys, resolveWidgetIcons } from "./icons"
import { buildWidgetSummary } from "./summary"
import { setWidgetSummary } from "./bridge"

export function WidgetSync() {
  const qc = useQueryClient()

  useEffect(() => {
    const iconCache = new Map<string, string>()
    const failedAt = new Map<string, number>()
    let pushSeq = 0

    const pushCurrentSummary = (snap: Snapshot | undefined) => {
      if (!snap || !isNative()) return
      const seq = ++pushSeq
      const summary = buildWidgetSummary(snap, new Date())
      // Rasterizar puede tardar segundos (imágenes remotas): los números salen ya y
      // los íconos después. Sin `icons`, el widget conserva los que tenía.
      if (collectWidgetIconKeys(summary).some((key) => !iconCache.has(key))) {
        void setWidgetSummary(summary)
      }
      void resolveWidgetIcons(summary, { cache: iconCache, failedAt }).then((icons) => {
        if (seq !== pushSeq) return
        void setWidgetSummary(summary, icons)
      })
    }

    pushCurrentSummary(qc.getQueryData<Snapshot>(SNAPSHOT_KEY))

    const unsubscribe = qc.getQueryCache().subscribe((event) => {
      if (event.type !== "updated") return
      if (event.query.queryKey[0] !== SNAPSHOT_KEY[0]) return
      const snap = event.query.state.data as Snapshot | undefined
      pushCurrentSummary(snap)
    })

    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") return
      pushCurrentSummary(qc.getQueryData<Snapshot>(SNAPSHOT_KEY))
    }
    document.addEventListener("visibilitychange", onVisibilityChange)

    return () => {
      pushSeq += 1
      unsubscribe()
      document.removeEventListener("visibilitychange", onVisibilityChange)
    }
  }, [qc])

  return null
}
