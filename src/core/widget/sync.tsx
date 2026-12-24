import { useEffect } from "react"
import { useNavigate } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { isNative } from "@/core/lib/native"
import { SNAPSHOT_KEY } from "@/core/lib/snapshot"
import type { Snapshot } from "@/core/store/types"
import { resolveWidgetIcons } from "./icons"
import { buildWidgetSummary } from "./summary"
import { consumePendingWidgetRoute, setWidgetSummary } from "./bridge"

export function WidgetSync() {
  const qc = useQueryClient()
  const navigate = useNavigate()

  useEffect(() => {
    const iconCache = new Map<string, string>()
    const failedAt = new Map<string, number>()
    let pushSeq = 0

    const pushCurrentSummary = (snap: Snapshot | undefined) => {
      if (!snap || !isNative()) return
      const seq = ++pushSeq
      const summary = buildWidgetSummary(snap, new Date())
      void resolveWidgetIcons(summary, { cache: iconCache, failedAt }).then((icons) => {
        if (seq !== pushSeq) return
        void setWidgetSummary(summary, icons)
      })
    }

    pushCurrentSummary(qc.getQueryData<Snapshot>(SNAPSHOT_KEY))

    void consumePendingWidgetRoute().then((route) => {
      if (route) navigate(route)
    })

    const onNavigate = (event: Event) => {
      const route = (event as CustomEvent<string>).detail
      if (typeof route === "string" && route.startsWith("/")) {
        navigate(route)
      }
    }
    window.addEventListener("octa:navigate", onNavigate)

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
      window.removeEventListener("octa:navigate", onNavigate)
      unsubscribe()
      document.removeEventListener("visibilitychange", onVisibilityChange)
    }
  }, [qc, navigate])

  return null
}
