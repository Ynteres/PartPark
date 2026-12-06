import { useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { signInMessage } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Alert, AuthLayout, Notice } from '../ui'

/** Krok 1: e-mail i hasło. Błędne dane zawsze dają ten sam komunikat. */
export function Login({ notice, onDone }: { notice: string | null; onDone: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setPassword('')
    if (signInError) {
      setBusy(false)
      setError(signInMessage(signInError))
      passwordRef.current?.focus()
      return
    }
    onDone()
  }

  const checkCapsLock = (e: KeyboardEvent<HTMLInputElement>) => setCapsLock(e.getModifierState('CapsLock'))

  return (
    <AuthLayout title="Zaloguj się">
      <Notice>{notice}</Notice>
      <form onSubmit={submit} noValidate>
        <Alert id="login-error">{error}</Alert>
        <label htmlFor="email">E-mail</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-describedby={error ? 'login-error' : undefined}
        />
        <label htmlFor="password">Hasło</label>
        <div className="password-field">
          <input
            id="password"
            name="password"
            ref={passwordRef}
            type={show ? 'text' : 'password'}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={checkCapsLock}
            onKeyUp={checkCapsLock}
            aria-describedby={error ? 'login-error' : undefined}
          />
          <button type="button" className="link" onClick={() => setShow(!show)} aria-pressed={show}>
            {show ? 'Ukryj hasło' : 'Pokaż hasło'}
          </button>
        </div>
        {capsLock && <p className="hint">Włączony Caps Lock</p>}
        <button type="submit" className="primary" disabled={busy || !email || !password}>
          {busy ? 'Logowanie…' : 'Zaloguj się'}
        </button>
      </form>
    </AuthLayout>
  )
}
