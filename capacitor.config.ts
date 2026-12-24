import type { CapacitorConfig } from "@capacitor/cli"

// La app en Android carga la URL de producción (ADR 0029): un deploy web actualiza el APK solo.
// Configurá la URL real de producción con CAPACITOR_SERVER_URL antes de correr `cap sync`.
const config: CapacitorConfig = {
  appId: "app.octa.mobile",
  appName: "Octa",
  webDir: "dist",
  backgroundColor: "#131315",
  server: {
    url: process.env.CAPACITOR_SERVER_URL || "https://octa.acbc.dev/",
    cleartext: false,
    errorPath: "offline.html",
  },
  plugins: {
    SystemBars: {
      // Evita el salto inicial de safe-area antes de que SystemBars lea el meta viewport.
      initialViewportFitValueHint: "cover",
    },
    LocalNotifications: {
      smallIcon: "ic_stat_octa",
    },
  },
}

export default config
