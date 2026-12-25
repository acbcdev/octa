import { useRef, useState } from "react"
import { ArrowLeft, CircleAlert, HardDrive, LoaderCircle, RotateCw } from "lucide-react"
import { Logo } from "@/core/components/sidebar"
import { Button } from "@/core/ui/button"
import { Input } from "@/core/ui/input"
import { store } from "@/core/store"
import { setStorageMode } from "@/core/store/mode"

type ErrorCopy = { title: string; hint: string }

// Supabase devuelve mensajes crudos en inglés. Los conocidos se traducen a qué pasó + qué hacer.
const EMAIL_ERRORS: Record<string, ErrorCopy> = {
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
  hint: "Revisá el código o pedí otro.",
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

const messageOf = (err: unknown) => (err instanceof Error ? err.message : "")

// "48172056" → "4817 2056". Solo presentación: el estado guarda los dígitos pelados.
const groupCode = (code: string) => code.replace(/^(\d{4})(?=\d)/, "$1 ")

export function Login() {
  const [step, setStep] = useState<"email" | "code">("email")
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [loading, setLoading] = useState(false)
  const [resent, setResent] = useState(false)
  const [error, setError] = useState<ErrorCopy | null>(null)
  const codeRef = useRef<HTMLInputElement>(null)
  const onCode = step === "code"

  async function requestCode() {
    setError(null)
    setResent(false)
    setLoading(true)
    try {
      await store.auth.signIn(email)
      setCode("")
      setResent(onCode)
      setStep("code")
      codeRef.current?.focus()
    } catch (err) {
      setError(EMAIL_ERRORS[messageOf(err)] ?? EMAIL_FALLBACK)
    } finally {
      setLoading(false)
    }
  }

  async function verifyCode() {
    setError(null)
    setLoading(true)
    try {
      await store.auth.verifyOtp(email, code)
    } catch (err) {
      setError(resolveCodeError(messageOf(err)))
    } finally {
      setLoading(false)
    }
  }

  function changeCode(e: React.ChangeEvent<HTMLInputElement>) {
    const el = e.currentTarget
    const before = el.value.slice(0, el.selectionStart ?? undefined).replace(/\D/g, "").length
    setCode(el.value.replace(/\D/g, "").slice(0, OTP_LENGTH))
    // Reagrupar reescribe el valor y mandaría el cursor al final al corregir un dígito del medio.
    const caret = before > 4 ? before + 1 : before
    requestAnimationFrame(() => el.setSelectionRange(caret, caret))
  }

  function changeEmail() {
    setStep("email")
    setCode("")
    setError(null)
    setResent(false)
  }

  const submitLabel = onCode ? "Entrar" : "Siguiente"
  const field = {
    // readOnly y no disabled: conserva el foco (y el teclado abierto en mobile) mientras carga.
    readOnly: loading,
    enterKeyHint: "go",
    "aria-invalid": !!error,
    "aria-describedby": "login-status",
  } as const

  return (
    // dvh, no screen: en iOS 100vh incluye la zona bajo la barra del navegador.
    <main className="fade-in flex min-h-dvh flex-col items-center justify-center gap-4 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))]">
      {/* Anatomía de la card de Repaso (ADR 0023). Los dos pasos miden lo mismo: solo cambian el
          título, el campo y el texto del pie, que tiene su lugar reservado. */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void (onCode ? verifyCode() : requestCode())
        }}
        className="w-full max-w-2xl rounded-2xl bg-hero p-5 shadow-hero sm:px-10 sm:py-8"
      >
        <Logo className="mb-6 size-8 sm:mb-10" />
        <h1 key={`title-${step}`} className="note-in mb-6 text-display max-md:text-2xl">
          {onCode ? "Revisá tu correo" : "Entrá a Octa"}
        </h1>

        {onCode ? (
          <Input
            key="code"
            {...field}
            ref={codeRef}
            autoFocus
            aria-label="Código de 8 dígitos"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="0000 0000"
            value={groupCode(code)}
            onChange={changeCode}
            className="h-13 px-4 font-mono text-lg tracking-widest [word-spacing:0.35em] max-md:text-lg"
          />
        ) : (
          <Input
            key="email"
            {...field}
            // Solo al volver del código: en la primera carga no abre el teclado del celular.
            autoFocus={email !== ""}
            aria-label="Email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="tu@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-13 px-4 text-md"
          />
        )}

        <div className="mt-3 flex flex-col gap-3 sm:mt-6 sm:flex-row sm:items-center sm:gap-6 sm:border-t sm:border-foreground/8 sm:pt-5">
          <div id="login-status" className="min-h-10 min-w-0 flex-1 text-sm sm:content-center">
            {error ? (
              <div role="alert" className="fade-in flex gap-2">
                <CircleAlert className="mt-0.5 shrink-0 text-destructive" />
                <p className="text-muted-foreground">
                  <span className="font-medium text-destructive">{error.title}.</span> {error.hint}
                </p>
              </div>
            ) : (
              onCode && (
                <p role="status" className="line-clamp-2 break-all text-muted-foreground">
                  {resent && "Reenviado a "}
                  {email}
                </p>
              )
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            {onCode && (
              <Button
                type="button"
                variant="secondary"
                size="icon-xl"
                aria-label="Usar otro email"
                disabled={loading}
                onClick={changeEmail}
              >
                <ArrowLeft />
              </Button>
            )}
            <Button
              type="submit"
              size="xl"
              aria-label={submitLabel}
              aria-busy={loading}
              disabled={loading || (onCode ? code.length !== OTP_LENGTH : !email)}
              className="max-sm:flex-1 sm:w-32"
            >
              {loading ? <LoaderCircle className="animate-spin" /> : submitLabel}
            </Button>
          </div>
        </div>
      </form>

      {onCode ? (
        <Button
          variant="ghost"
          disabled={loading}
          onClick={() => void requestCode()}
          className="h-11 px-4 text-muted-foreground"
        >
          <RotateCw />
          Pedir otro código
        </Button>
      ) : (
        // La puerta al modo local: vive acá porque resuelve justo el caso de quien todavía no
        // tiene cuenta. Recarga (setStorageMode) y arranca contra el navegador.
        <Button
          variant="ghost"
          disabled={loading}
          onClick={() => setStorageMode("local")}
          className="h-11 px-4 text-muted-foreground"
        >
          <HardDrive />
          Probar sin cuenta · queda en este dispositivo
        </Button>
      )}
    </main>
  )
}
