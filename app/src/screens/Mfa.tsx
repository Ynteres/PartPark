import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { MSG, cleanCode, codeMessage, verifyCode } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Alert, AuthLayout } from '../ui'

function CodeField({ value, onChange, invalid }: { value: string; onChange: (v: string) => void; invalid: boolean }) {
  return (
    <>
      <label htmlFor="code">Kod (6 cyfr)</label>
      <input
        id="code"
        name="code"
        className="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        autoFocus
        value={value}
        onChange={(e) => onChange(cleanCode(e.target.value))}
        aria-describedby={invalid ? 'code-error' : undefined}
      />
    </>
  )
}

/** Krok 2: kod z aplikacji uwierzytelniającej dla konta, które ma już drugi składnik. */
export function MfaChallenge({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    const factors = await supabase.auth.mfa.listFactors()
    const factor = factors.data?.totp[0]
    const failure = factor ? await verifyCode(factor.id, code) : (factors.error ?? { status: 400 })
    if (failure) {
      setBusy(false)
      setCode('')
      setError(codeMessage(failure))
      return
    }
    onDone()
  }

  return (
    <AuthLayout title="Wpisz kod z aplikacji uwierzytelniającej">
      <form onSubmit={submit} noValidate>
        <Alert id="code-error">{error}</Alert>
        <CodeField value={code} onChange={setCode} invalid={Boolean(error)} />
        <button type="submit" className="primary" disabled={busy || code.length !== 6}>
          {busy ? 'Sprawdzam…' : 'Potwierdź'}
        </button>
      </form>
      <button type="button" className="link" onClick={onBack}>
        Wróć do logowania
      </button>
    </AuthLayout>
  )
}

type Enrollment = { factorId: string; qr: string; secret: string }

/** Biblioteka zwraca kod QR jako „data:image/svg+xml;utf-8,<svg…>”. Kodujemy SVG, żeby znak # go nie uciął. */
function qrDataUrl(qr: string): string {
  const svg = qr.replace(/^data:image\/svg\+xml;utf-8,/, '')
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/** Pierwsze logowanie: dodanie aplikacji uwierzytelniającej. Bez niej konto nie zobaczy żadnych danych. */
export function MfaEnroll({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null)
  const [showSecret, setShowSecret] = useState(false)
  const [copied, setCopied] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    void (async () => {
      // Niedokończone wcześniejsze próby zostawiają niepotwierdzony składnik: usuwamy go przed nową próbą.
      const existing = await supabase.auth.mfa.listFactors()
      for (const f of existing.data?.all ?? []) {
        if (f.factor_type === 'totp' && f.status === 'unverified') {
          await supabase.auth.mfa.unenroll({ factorId: f.id })
        }
      }
      const { data, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: 'totp' })
      if (enrollError || !data || data.type !== 'totp') {
        setError(enrollError?.status === 429 ? MSG.tooManyAttempts : MSG.enrollFailed)
        return
      }
      setEnrollment({ factorId: data.id, qr: qrDataUrl(data.totp.qr_code), secret: data.totp.secret })
    })()
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || !enrollment) return
    setBusy(true)
    setError(null)
    const failure = await verifyCode(enrollment.factorId, code)
    if (failure) {
      setBusy(false)
      setCode('')
      setError(codeMessage(failure))
      return
    }
    onDone()
  }

  async function copySecret() {
    if (!enrollment) return
    await navigator.clipboard.writeText(enrollment.secret)
    setCopied(true)
  }

  const groupedSecret = enrollment?.secret.replace(/(.{4})/g, '$1 ').trim()

  return (
    <AuthLayout title="Dodaj aplikację uwierzytelniającą">
      <form onSubmit={submit} noValidate>
        <ol className="steps">
          <li>Zainstaluj aplikację uwierzytelniającą, np. Google Authenticator.</li>
          <li>
            Zeskanuj kod QR.
            {enrollment && (
              <>
                <span className="qr">
                  <img src={enrollment.qr} width="180" height="180" alt="Kod QR do aplikacji uwierzytelniającej" />
                </span>
                {showSecret ? (
                  <span className="secret">
                    <code>{groupedSecret}</code>
                    <button type="button" className="link" onClick={copySecret}>
                      {copied ? 'Skopiowano' : 'Kopiuj'}
                    </button>
                  </span>
                ) : (
                  <button type="button" className="link" onClick={() => setShowSecret(true)}>
                    Nie możesz zeskanować? Pokaż klucz
                  </button>
                )}
              </>
            )}
          </li>
          <li>Wpisz 6-cyfrowy kod z aplikacji.</li>
        </ol>
        <Alert id="code-error">{error}</Alert>
        <CodeField value={code} onChange={setCode} invalid={Boolean(error)} />
        <button type="submit" className="primary" disabled={busy || !enrollment || code.length !== 6}>
          {busy ? 'Sprawdzam…' : 'Włącz i zaloguj'}
        </button>
      </form>
      <button type="button" className="link" onClick={onBack}>
        Wróć do logowania
      </button>
    </AuthLayout>
  )
}
