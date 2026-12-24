import { useState } from "react"
import { Check, CircleAlert, HardDrive, LoaderCircle } from "lucide-react"
import { Button } from "@/core/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/core/ui/field"
import { Input } from "@/core/ui/input"
import { store } from "@/core/store"
import { setStorageMode } from "@/core/store/mode"

// Supabase devuelve mensajes crudos en inglés. Los conocidos se traducen a qué pasó + qué hacer.
const EMAIL_ERRORS: Record<string, { title: string; hint: string }> = {
  "email rate limit exceeded": {
    title: "Pediste varios códigos seguidos",
    hint: "Revisá el último que te llegó (mirá spam) o esperá unos minutos.",
  },
}
const EMAIL_FALLBACK = {
  title: "No pudimos enviar el código",
  hint: "Revisá tu conexión e intentá de nuevo.",
}
const OTP_LENGTH = 8

const CODE_INVALID = {
  title: "Código inválido o vencido",
  hint: `Revisá los ${OTP_LENGTH} dígitos o pedí otro código.`,
}
const CODE_FALLBACK = {
  title: "No pudimos verificar el código",
  hint: "Revisá tu conexión e intentá de nuevo.",
}

function resolveCodeError(message: string) {
  const lower = message.toLowerCase()
  if (lower.includes("invalid") || lower.includes("expired") || lower.includes("token")) {
    return CODE_INVALID
  }
  return CODE_FALLBACK
}

export function Login() {
  const [step, setStep] = useState<"email" | "code">("email")
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const errorCopy =
    error === null
      ? null
      : step === "email"
        ? (EMAIL_ERRORS[error] ?? EMAIL_FALLBACK)
        : resolveCodeError(error)

  async function requestCode() {
    setError(null)
    setLoading(true)
    try {
      await store.auth.signIn(email)
      setCode("")
      setStep("code")
    } catch (err) {
      setError(err instanceof Error ? err.message : "")
    } finally {
      setLoading(false)
    }
  }

  async function sendEmail(e: React.FormEvent) {
    e.preventDefault()
    await requestCode()
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await store.auth.verifyOtp(email, code)
    } catch (err) {
      setError(err instanceof Error ? err.message : "")
    } finally {
      setLoading(false)
    }
  }

  function changeEmail() {
    setStep("email")
    setCode("")
    setError(null)
  }

  return (
    // dvh, no screen: en iOS 100vh incluye la zona bajo la barra del navegador.
    // Mobile: marca arriba, acciones ancladas abajo (zona del pulgar). Desde lg, 50/50 a sangre.
    <div className="fade-in group flex min-h-dvh flex-col lg:grid lg:grid-cols-2">
      <section className="flex flex-1 flex-col justify-between gap-8 p-6 sm:p-12 lg:bg-hero lg:p-16">
        <img src="/favicon.svg" alt="" className="size-12 sm:size-24" />
        <div>
          <h1 className="text-4xl font-semibold tracking-tighter sm:text-8xl">Octa</h1>
          {/* Se oculta al enfocar el input (mobile) para dejarle aire al teclado. */}
          <p className="mt-3 max-w-md text-lg text-muted-foreground transition-opacity duration-200 group-has-[input:focus]:opacity-0 sm:mt-6 sm:text-xl lg:group-has-[input:focus]:opacity-100">
            Tu registro de estudio. Repasá, trackeá, avanzá.
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-3 border-t border-border p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-12 lg:justify-center lg:gap-10 lg:border-t-0 lg:p-20">
        <div>
          <h2 className="text-xl font-semibold tracking-tighter sm:text-5xl">Entrá.</h2>
          <p className="mt-1 text-base text-muted-foreground sm:mt-3 sm:text-lg">
            Te mandamos un código de {OTP_LENGTH} dígitos al mail. Sin contraseña.
          </p>
        </div>

        <div className="max-w-lg">
          {step === "code" ? (
            <div className="fade-in flex flex-col gap-3">
              <p className="flex items-center gap-2 text-lg font-medium text-signal">
                <Check className="size-5" />
                Código enviado
              </p>
              <p className="text-base text-fg-secondary">
                Ingresá el código de {OTP_LENGTH} dígitos que mandamos a{" "}
                <span className="break-all text-foreground">{email}</span>.
              </p>
              <form onSubmit={verifyCode}>
                <FieldGroup className="gap-3">
                  <Field>
                    <FieldLabel htmlFor="code" className="eyebrow">
                      Código
                    </FieldLabel>
                    <Input
                      id="code"
                      type="text"
                      required
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={OTP_LENGTH}
                      enterKeyHint="go"
                      aria-invalid={!!error}
                      placeholder="12345678"
                      value={code}
                      onChange={(e) =>
                        setCode(e.target.value.replace(/\D/g, "").slice(0, OTP_LENGTH))
                      }
                      // text-lg (20px): iOS Safari hace auto-zoom sobre cualquier input < 16px.
                      className="h-14 rounded-pill px-6 font-mono text-lg tracking-widest"
                    />
                  </Field>
                  {errorCopy && (
                    <div
                      role="alert"
                      className="fade-in flex gap-3 rounded-xl bg-destructive/10 px-5 py-4"
                    >
                      <CircleAlert className="mt-0.5 size-5 text-destructive" />
                      <div className="text-base">
                        <p className="font-medium">{errorCopy.title}</p>
                        <p className="mt-0.5 text-muted-foreground">{errorCopy.hint}</p>
                      </div>
                    </div>
                  )}
                  <Button
                    type="submit"
                    size="lg"
                    disabled={loading || code.length !== OTP_LENGTH}
                    className="h-14 px-8 text-base max-md:w-full"
                  >
                    {loading ? (
                      <>
                        <LoaderCircle className="animate-spin" />
                        Verificando…
                      </>
                    ) : (
                      "Entrar"
                    )}
                  </Button>
                </FieldGroup>
              </form>
              <div className="flex flex-wrap gap-x-6 gap-y-1">
                <Button
                  type="button"
                  variant="link"
                  disabled={loading}
                  className="min-h-11 px-0 text-muted-foreground"
                  onClick={() => void requestCode()}
                >
                  Pedir otro código
                </Button>
                <Button
                  type="button"
                  variant="link"
                  className="min-h-11 px-0 text-muted-foreground"
                  onClick={changeEmail}
                >
                  Usar otro email
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={sendEmail}>
              <FieldGroup className="gap-3">
                <Field>
                  <FieldLabel htmlFor="email" className="eyebrow">
                    Email
                  </FieldLabel>
                  <Input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    inputMode="email"
                    enterKeyHint="go"
                    aria-invalid={!!error}
                    placeholder="tu@email.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    // text-lg (20px): iOS Safari hace auto-zoom sobre cualquier input < 16px.
                    className="h-14 rounded-pill px-6 text-lg"
                  />
                </Field>
                {errorCopy && (
                  <div
                    role="alert"
                    className="fade-in flex gap-3 rounded-xl bg-destructive/10 px-5 py-4"
                  >
                    <CircleAlert className="mt-0.5 size-5 text-destructive" />
                    <div className="text-base">
                      <p className="font-medium">{errorCopy.title}</p>
                      <p className="mt-0.5 text-muted-foreground">{errorCopy.hint}</p>
                    </div>
                  </div>
                )}
                <Button
                  type="submit"
                  size="lg"
                  disabled={loading}
                  className="h-14 px-8 text-base max-md:w-full"
                >
                  {loading ? (
                    <>
                      <LoaderCircle className="animate-spin" />
                      Enviando…
                    </>
                  ) : (
                    "Enviar código"
                  )}
                </Button>
              </FieldGroup>
            </form>
          )}
        </div>

        {/* La puerta al modo local: vive acá porque resuelve justo el caso de quien todavía no
            tiene cuenta. Recarga (setStorageMode) y arranca contra el navegador. */}
        <Button
          variant="ghost"
          onClick={() => setStorageMode("local")}
          className="min-h-12 max-w-lg text-base text-fg-secondary"
        >
          <HardDrive />
          Probar sin cuenta · queda en este navegador
        </Button>
      </section>
    </div>
  )
}
