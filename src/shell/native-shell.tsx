import type { ReactNode } from "react"
import { ReminderSync } from "@/core/native/notifications/reminder-sync"
import { WidgetSync } from "@/core/native/widget/sync"
import { WalletSync } from "@/expenses/wallet-sync"
import { TimerEffectsContext } from "@/habits/habit-timer"
import { nativeTimerEffects } from "@/habits/native-timer-effects"
import { PermissionIntro } from "@/shell/permission-intro"

// Todo lo que solo existe en el APK (ADR 0029) entra por acá. `app.tsx` lo carga con lazy() detrás
// de isNative(): un import estático de este módulo o de sus piezas lo devuelve al bundle web.
export function NativeShell({ children }: { children: ReactNode }) {
  return (
    <TimerEffectsContext.Provider value={nativeTimerEffects}>
      {children}
      <ReminderSync />
      <WidgetSync />
      <WalletSync />
      <PermissionIntro />
    </TimerEffectsContext.Provider>
  )
}
