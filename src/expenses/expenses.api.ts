import { useSnapshot, useSnapshotMutation } from "@/core/lib/snapshot"
import { store } from "@/core/store"
import type { MovementInput, Snapshot } from "@/core/store/types"
import type { Account, Movement } from "@/core/types/database"

export function useLedger() {
  return useSnapshot(({ accounts, movements }) => ({ accounts, movements }))
}

export type AccountValues = Pick<Account, "id" | "name" | "currency" | "initial" | "cards">

// El id lo elige el cliente: la fila optimista y la guardada son la misma.
const created = () => ({
  user_id: "",
  deleted_at: null,
  created_at: new Date().toISOString(),
})

function upsert<T extends { id: string }>(rows: T[], row: T) {
  return rows.some((r) => r.id === row.id)
    ? rows.map((r) => (r.id === row.id ? row : r))
    : [...rows, row]
}

export function useSaveAccount() {
  return useSnapshotMutation(
    ({ create, ...account }: AccountValues & { create: boolean }) =>
      store.save("accounts", account, { create }),
    {
      sow: (snap, { create, ...account }) => {
        const before = create ? created() : snap?.accounts.find((a) => a.id === account.id)
        if (!snap || !before) return snap
        return { ...snap, accounts: upsert(snap.accounts, { ...before, ...account }) }
      },
    },
  )
}

// Sus Movimientos quedan, sin cuenta a la vista: lo gastado se gastó igual.
export function useDeleteAccount() {
  return useSnapshotMutation((id: string) => store.softDelete("accounts", id), {
    sow: (snap, id) => snap && { ...snap, accounts: snap.accounts.filter((a) => a.id !== id) },
  })
}

export type MovementValues = Required<
  Pick<
    MovementInput,
    | "id"
    | "type"
    | "day"
    | "amount"
    | "currency"
    | "account_id"
    | "to_account_id"
    | "to_amount"
    | "to_currency"
    | "category"
    | "description"
  >
>
type Saving = MovementValues & { create: boolean; card: string | null }

// Elegirle cuenta a un pago de Google Wallet enseña de quién es esa tarjeta: los que vengan, y los que
// estaban sin cuenta, caen ahí solos. Una tarjeta es de una sola Cuenta.
export function learnedCards(
  accounts: Account[],
  { card, account_id }: Pick<Saving, "card" | "account_id">,
): Pick<Account, "id" | "cards">[] {
  if (!card || !account_id) return []
  return accounts.flatMap(({ id, cards }) => {
    const has = cards.includes(card)
    if (id === account_id) return has ? [] : [{ id, cards: [...cards, card] }]
    return has ? [{ id, cards: cards.filter((c) => c !== card) }] : []
  })
}

export function useSaveMovement() {
  return useSnapshotMutation(
    async ({ create, card, ...movement }: Saving) => {
      await store.save("movements", movement, { create })
      // Se lee de la base y no del cache: ahí la siembra optimista ya lo dio por aprendido.
      const { accounts } = card ? await store.snapshot() : { accounts: [] }
      for (const change of learnedCards(accounts, { card, account_id: movement.account_id }))
        await store.save("accounts", change)
    },
    {
      sow: (snap, { create, card, ...movement }): Snapshot | undefined => {
        const before = create
          ? { ...created(), card: null, capture_key: null }
          : snap?.movements.find((m) => m.id === movement.id)
        if (!snap || !before) return snap
        const row: Movement = { ...before, ...movement }
        const learned = learnedCards(snap.accounts, { card, account_id: movement.account_id })
        return {
          ...snap,
          movements: upsert(snap.movements, row),
          accounts: snap.accounts.map((a) => ({ ...a, ...learned.find((l) => l.id === a.id) })),
        }
      },
    },
  )
}

export function useDeleteMovement() {
  return useSnapshotMutation((id: string) => store.softDelete("movements", id), {
    sow: (snap, id) => snap && { ...snap, movements: snap.movements.filter((m) => m.id !== id) },
  })
}
