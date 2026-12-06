import { useState } from 'react'
import type { FormEvent } from 'react'
import { MIN_PASSWORD_LENGTH, MSG, passwordMessage, pendingPassword } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Alert, AuthLayout } from '../ui'

/**
 * Link z własnego szablonu wiadomości (token_hash). Potwierdzenie następuje dopiero po kliknięciu przycisku,
 * żeby skaner poczty, który otwiera linki, nie zużył jednorazowego tokenu.
 */
export function ConfirmLink({
  tokenHash,
  type,
  onDone,
  onFailed,
}: {
  tokenHash: string
  type: 'invite' | 'recovery'
  onDone: () => void
  onFailed: () => void
}) {
  const [busy, setBusy] = useState(false)

  async function confirm() {
    setBusy(true)
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
    window.history.replaceState(null, '', window.location.pathname)
    if (error) {
      onFailed()
      return
    }
    pendingPassword.set()
    onDone()
  }

  return (
    <AuthLayout title="Ustaw hasło do konta PartPark">
      <p>Ten link jest jednorazowy. Kliknij „Kontynuuj”, żeby ustawić hasło.</p>
      <button type="button" className="primary" onClick={confirm} disabled={busy}>
        {busy ? 'Sprawdzam…' : 'Kontynuuj'}
      </button>
    </AuthLayout>
  )
}

/** Ustawienie hasła po zaproszeniu albo po odzyskaniu dostępu. Hasło ustawia sam użytkownik. */
export function SetPassword({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (password.length < MIN_PASSWORD_LENGTH) return setError(MSG.weakPassword)
    if (password !== repeat) return setError(MSG.passwordMismatch)
    setBusy(true)
    setError(null)
    const { error: updateError } = await supabase.auth.updateUser({ password })
    if (updateError) {
      setBusy(false)
      setError(passwordMessage(updateError))
      return
    }
    pendingPassword.clear()
    onDone()
  }

  const type = show ? 'text' : 'password'

  return (
    <AuthLayout title="Ustaw hasło">
      <form onSubmit={submit} noValidate>
        <p id="password-rules" className="hint">
          Co najmniej {MIN_PASSWORD_LENGTH} znaków. Możesz wkleić hasło z menedżera haseł.
        </p>
        <Alert id="password-error">{error}</Alert>
        <label htmlFor="new-password">Nowe hasło</label>
        <div className="password-field">
          <input
            id="new-password"
            name="new-password"
            type={type}
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            required
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby={error ? 'password-error password-rules' : 'password-rules'}
          />
          <button type="button" className="link" onClick={() => setShow(!show)} aria-pressed={show}>
            {show ? 'Ukryj hasło' : 'Pokaż hasło'}
          </button>
        </div>
        <label htmlFor="repeat-password">Powtórz hasło</label>
        <input
          id="repeat-password"
          name="repeat-password"
          type={type}
          autoComplete="new-password"
          required
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
        />
        <button type="submit" className="primary" disabled={busy || !password || !repeat}>
          {busy ? 'Zapisuję…' : 'Zapisz hasło'}
        </button>
      </form>
      <button type="button" className="link" onClick={onBack}>
        Wróć do logowania
      </button>
    </AuthLayout>
  )
}
