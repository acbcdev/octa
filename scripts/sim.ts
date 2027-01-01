// Corre Octa sin pantalla: muchas semillas, muchos días, en segundos. Ver docs/testing-mode.md.
//   pnpm sim --seeds 30 --days 90 --scenario demo --now 2026-03-02T09:00 [--seed 7] [--json]
import { execFile } from "node:child_process"
import { availableParallelism } from "node:os"
import { parseArgs, promisify } from "node:util"
import { SCENARIOS } from "@/testing/scenarios"
import { parseOptions, sessionLink, startSession, type Options } from "@/testing/session"
import type { Violation } from "@/testing/simulate"

const { values } = parseArgs({
  options: {
    scenario: { type: "string", default: "demo" },
    now: { type: "string" },
    days: { type: "string", default: "90" },
    seeds: { type: "string", default: "30" },
    seed: { type: "string", default: "1" },
    json: { type: "boolean", default: false },
    list: { type: "boolean", default: false },
    // Interno: este proceso es una de las partes de otra corrida.
    part: { type: "boolean", default: false },
  },
})

type Failure = { seed: number; violations: Violation[]; link: string }
type Result = { actions: number; failures: Failure[] }

const print = (text: string) => process.stdout.write(`${text}\n`)
const run = promisify(execFile)

async function runSeeds(first: Options, count: number): Promise<Result> {
  const result: Result = { actions: 0, failures: [] }
  for (let i = 0; i < count; i++) {
    const options = { ...first, seed: first.seed + i }
    const session = await startSession(options)
    session.stop()
    if (!session.simulation) continue
    const { actions, violations } = session.simulation
    result.actions += actions
    if (violations.length)
      result.failures.push({ seed: options.seed, violations, link: sessionLink(options) })
  }
  return result
}

// El reloj y el azar son globales del proceso: para correr semillas a la vez hacen falta procesos.
async function runParallel(first: Options, count: number): Promise<Result> {
  const size = Math.ceil(count / Math.min(8, availableParallelism()))
  if (size === count) return runSeeds(first, count)
  const { scenario, now, days } = first
  const parts = Array.from({ length: Math.ceil(count / size) }, async (_, i) => {
    const args = Object.entries({
      scenario,
      now,
      days,
      seed: first.seed + i * size,
      seeds: Math.min(size, count - i * size),
    }).map(([name, value]) => `--${name}=${value}`)
    const { stdout } = await run(process.execPath, [import.meta.filename, "--part", ...args])
    return JSON.parse(stdout) as Result
  })
  const results = await Promise.all(parts)
  return {
    actions: results.reduce((sum, r) => sum + r.actions, 0),
    failures: results.flatMap((r) => r.failures),
  }
}

async function main() {
  if (values.list) {
    for (const [name, s] of Object.entries(SCENARIOS)) print(`${name}: ${s.description}`)
    return
  }
  const params = new URLSearchParams({
    test: values.scenario,
    seed: values.seed,
    days: values.days,
    ...(values.now && { now: values.now }),
  })
  const first = parseOptions(params)!
  const count = Number(values.seeds)
  if (!Number.isInteger(count) || count < 1) throw new Error(`seeds inválido: "${values.seeds}"`)
  if (values.part) return print(JSON.stringify(await runSeeds(first, count)))

  const started = performance.now()
  const { actions, failures } = await runParallel(first, count)
  const seconds = Number(((performance.now() - started) / 1000).toFixed(1))
  if (failures.length) process.exitCode = 1
  if (values.json)
    return print(JSON.stringify({ ...first, seeds: count, actions, seconds, failures }))

  for (const { seed, violations, link } of failures) {
    for (const v of violations) print(`✗ semilla ${seed}, ${v.day}: ${v.rule} (${v.detail})`)
    print(`  ${link}`)
  }
  print(
    `${count - failures.length}/${count} semillas bien · ${first.days} días cada una · ${actions} acciones · ${seconds} s`,
  )
}

try {
  await main()
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : error}\n`)
  process.exitCode = 2
}
