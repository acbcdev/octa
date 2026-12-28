// bun prototypes/inversiones/check.ts — the two worked examples from the spec.
const assert = (ok: boolean, message = "failed") => {
  if (!ok) throw new Error(message)
}
import { position, type Op } from "./data"
const o = (type: Op["type"], date: string, qty: number, price: number, rate = 4000): Op => ({
  id: date,
  symbol: "X",
  type,
  date,
  qty,
  price,
  rate,
  fee: 0,
  currency: "USD",
  reason: "",
})
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`)
const a = position(
  [o("compra", "1", 10, 100), o("compra", "2", 10, 200), o("venta", "3", 5, 180)],
  180,
)
near(a.realized.usd, 150)
near(a.cost.usd / a.qty, 150)
const b = position([o("compra", "1", 10, 100)], 110, 3700).gain!
near(b.cop, 70_000)
near(b.asset, 370_000)
near(b.fx, -300_000)
assert(position([o("venta", "1", 1, 1)], 1).broken)
