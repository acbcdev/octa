import type { LanguageModel } from "ai"
import {
  createEditSkillRunner,
  createFakeEditSkillRunner,
  EDIT_SKILLS,
  NoProviderError,
} from "@/core/agent/edit-skill"
import type { ProviderConfig } from "@/core/agent/provider"

const FAKE_PROVIDER: ProviderConfig = {
  id: "p",
  kind: "anthropic",
  name: "A",
  apiKey: "k",
  models: [{ id: "m", visible: true }],
}

const FAKE_MODEL = {} as LanguageModel

function streamFrom(parts: Array<Record<string, unknown>>) {
  return (() => ({
    fullStream: (async function* () {
      for (const p of parts) yield p
    })(),
  })) as never
}

describe("createEditSkillRunner (adapter de producción)", () => {
  test("lanza NoProviderError si no hay Proveedor activo", async () => {
    const runner = createEditSkillRunner({ resolveActive: () => null })
    await expect(
      runner({ skill: 0, markdown: "hola", abortSignal: new AbortController().signal }),
    ).rejects.toBeInstanceOf(NoProviderError)
  })

  test("transmite text-delta y reasoning-delta, y quita cerco ``` innecesario", async () => {
    const reasoning: string[] = []
    const runner = createEditSkillRunner({
      resolveActive: () => ({ provider: FAKE_PROVIDER, modelId: "m" }),
      createModel: async () => FAKE_MODEL,
      streamText: streamFrom([
        { type: "reasoning-delta", text: "Analizo." },
        { type: "text-delta", text: "```markdown\n" },
        { type: "text-delta", text: "texto mejorado" },
        { type: "text-delta", text: "\n```" },
      ]),
    })

    const out = await runner({
      skill: 0,
      markdown: "texto original",
      abortSignal: new AbortController().signal,
      onReasoning: (d) => reasoning.push(d),
    })

    expect(out).toBe("texto mejorado")
    expect(reasoning).toEqual(["Analizo."])
  })

  test("preserva el cerco ``` si la entrada ya era un bloque de código", async () => {
    const runner = createEditSkillRunner({
      resolveActive: () => ({ provider: FAKE_PROVIDER, modelId: "m" }),
      createModel: async () => FAKE_MODEL,
      streamText: streamFrom([{ type: "text-delta", text: "```ts\nconst x = 1\n```" }]),
    })

    const out = await runner({
      skill: 3,
      markdown: "```ts\nconst x=1\n```",
      abortSignal: new AbortController().signal,
    })

    expect(out).toBe("```ts\nconst x = 1\n```")
  })

  test("falla si la respuesta llega vacía", async () => {
    const runner = createEditSkillRunner({
      resolveActive: () => ({ provider: FAKE_PROVIDER, modelId: "m" }),
      createModel: async () => FAKE_MODEL,
      streamText: streamFrom([{ type: "text-delta", text: "   " }]),
    })

    await expect(
      runner({ skill: 0, markdown: "hola", abortSignal: new AbortController().signal }),
    ).rejects.toThrow("La IA devolvió una respuesta vacía")
  })

  test("propaga errores del stream", async () => {
    const runner = createEditSkillRunner({
      resolveActive: () => ({ provider: FAKE_PROVIDER, modelId: "m" }),
      createModel: async () => FAKE_MODEL,
      streamText: streamFrom([{ type: "error", error: new Error("rate limit") }]),
    })

    await expect(
      runner({ skill: 0, markdown: "hola", abortSignal: new AbortController().signal }),
    ).rejects.toThrow("rate limit")
  })

  test("corta por inactividad tras timeoutMs con mensaje claro", async () => {
    vi.useFakeTimers()
    try {
      const runner = createEditSkillRunner({
        resolveActive: () => ({ provider: FAKE_PROVIDER, modelId: "m" }),
        createModel: async () => FAKE_MODEL,
        timeoutMs: 1000,
        streamText: (({ abortSignal }: { abortSignal: AbortSignal }) => ({
          fullStream: {
            [Symbol.asyncIterator]: () => ({
              next: () =>
                new Promise<IteratorResult<never>>((_, reject) => {
                  abortSignal.addEventListener("abort", () =>
                    reject(new DOMException("Aborted", "AbortError")),
                  )
                }),
            }),
          },
        })) as never,
      })

      const p = runner({
        skill: 0,
        markdown: "hola",
        abortSignal: new AbortController().signal,
      })
      const assertion = expect(p).rejects.toThrow(/El modelo no respondió en 1 s/)
      await vi.advanceTimersByTimeAsync(1000)
      await assertion
    } finally {
      vi.useRealTimers()
    }
  })

  test("abort externo propaga AbortError y no mensaje de timeout", async () => {
    const ctl = new AbortController()
    const runner = createEditSkillRunner({
      resolveActive: () => ({ provider: FAKE_PROVIDER, modelId: "m" }),
      createModel: async () => FAKE_MODEL,
      streamText: streamFrom([{ type: "abort" }]),
    })
    ctl.abort()

    await expect(
      runner({ skill: 0, markdown: "hola", abortSignal: ctl.signal }),
    ).rejects.toMatchObject({ name: "AbortError" })
  })

  test("usa EXPLAIN_RULE cuando la skill es mode=explain", async () => {
    let capturedInstructions = ""
    const explainIdx = EDIT_SKILLS.findIndex((s) => s.mode === "explain")
    const runner = createEditSkillRunner({
      resolveActive: () => ({ provider: FAKE_PROVIDER, modelId: "m" }),
      createModel: async () => FAKE_MODEL,
      streamText: (({ instructions }: { instructions: string }) => {
        capturedInstructions = instructions
        return {
          fullStream: (async function* () {
            yield { type: "text-delta", text: "Explicación breve." }
          })(),
        }
      }) as never,
    })

    const out = await runner({
      skill: explainIdx,
      markdown: "algo",
      abortSignal: new AbortController().signal,
    })
    expect(out).toBe("Explicación breve.")
    expect(capturedInstructions).toContain("explicación misma")
  })
})

describe("createFakeEditSkillRunner (adapter en memoria)", () => {
  test("registra llamadas y soporta secuencia de pasos (error → éxito)", async () => {
    const runner = createFakeEditSkillRunner([new Error("falló"), "corregido"])

    await expect(
      runner({ skill: 1, markdown: "uno", abortSignal: new AbortController().signal }),
    ).rejects.toThrow("falló")

    await expect(
      runner({ skill: 1, markdown: "uno", abortSignal: new AbortController().signal }),
    ).resolves.toBe("corregido")

    expect(runner.calls).toEqual([
      { skill: 1, markdown: "uno" },
      { skill: 1, markdown: "uno" },
    ])
  })

  test("respeta abortSignal ya abortado", async () => {
    const ctl = new AbortController()
    ctl.abort()
    const runner = createFakeEditSkillRunner("ok")
    await expect(
      runner({ skill: 0, markdown: "x", abortSignal: ctl.signal }),
    ).rejects.toMatchObject({ name: "AbortError" })
  })
})
