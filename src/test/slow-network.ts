// A server whose every request waits for the test to say when it lands, answers or fails. Lets a
// property test try the orders a real network can produce.
type Call = { touch: () => unknown; value?: unknown; landed: boolean; settle: Settle }
type Settle = { resolve: (v: unknown) => void; reject: (e: Error) => void }

export function slowNetwork() {
  let calls: Call[] = []
  const pick = (n: number, landed: boolean) => {
    const some = calls.filter((c) => c.landed === landed)
    return some[n % some.length]
  }
  const settle = (call: Call, run: (s: Settle) => void) => {
    calls = calls.filter((c) => c !== call)
    run(call.settle)
  }
  const land = (call: Call) => {
    call.value = call.touch()
    call.landed = true
  }
  return {
    request: <T>(touch: () => T) =>
      new Promise<T>((resolve, reject) => {
        calls.push({ touch, landed: false, settle: { resolve: resolve as never, reject } })
      }),
    idle: () => calls.length === 0,
    land(n: number) {
      const call = pick(n, false)
      if (call) land(call)
    },
    answer(n: number) {
      const call = pick(n, true)
      if (call) settle(call, (s) => s.resolve(call.value))
    },
    // Refused before touching the data.
    fail(n: number) {
      const call = pick(n, false)
      if (call) settle(call, (s) => s.reject(new Error("500")))
    },
    finish() {
      for (const call of calls) {
        if (!call.landed) land(call)
        settle(call, (s) => s.resolve(call.value))
      }
    },
  }
}
