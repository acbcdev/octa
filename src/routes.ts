// Single source of truth for app route patterns, URL builders, and route helpers.

export const ROUTES = {
  home: "/",
  login: "/login",
  oauthConsent: "/oauth/consent",
  notebook: "/notebook/:id",
  notebookWildcard: "/notebook/:id/*",
  notebookNote: "/notebook/:id/:noteId",
  note: "/note/:id",
  chat: "/chat/:id",
  investments: "/investments",
  investmentsAsset: "/investments/:assetId?",
  expenses: "/expenses",
  habits: "/habits",
} as const

export const route = {
  home: (options?: {
    newNotebook?: boolean
    arrange?: boolean
    save?: boolean
    newDue?: boolean
    newGoal?: boolean
    newFlashcard?: boolean
  }) => {
    if (options?.newNotebook) return "/?new=1"
    if (options?.arrange) return "/?arrange=1"
    if (options?.save) return "/?save=1"
    if (options?.newDue) return "/?due=1"
    if (options?.newGoal) return "/?goal=new"
    if (options?.newFlashcard) return "/?flashcard=new"
    return "/"
  },
  login: (next?: string) => (next ? `/login?next=${encodeURIComponent(next)}` : "/login"),
  notebook: (id: string, noteId?: string) =>
    noteId ? `/notebook/${id}/${noteId}` : `/notebook/${id}`,
  note: (id: string, notebookId?: string | null) =>
    notebookId ? `/notebook/${notebookId}/${id}` : `/note/${id}`,
  chat: (id: string) => `/chat/${id}`,
  investments: (assetId?: string) => (assetId ? `/investments/${assetId}` : "/investments"),
  habits: () => "/habits",
} as const

export function isInvestmentsPath(pathname: string): boolean {
  return pathname === ROUTES.investments || pathname.startsWith(`${ROUTES.investments}/`)
}

// ErrorBoundary key for the active section: resets when switching screens or notebooks,
// but NOT when switching notes inside a notebook (/notebook/:id/:noteId) or selecting
// an asset inside Investments (/investments/:assetId).
export function sectionBoundaryKey(pathname: string): string {
  return pathname
    .split("/")
    .slice(1, isInvestmentsPath(pathname) ? 2 : 3)
    .join("/")
}

export function isValidDeepLink(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//")
}
