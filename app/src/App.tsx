import { useCallback, useEffect, useRef, useState } from 'react'
import { INACTIVITY_MS, MSG, nextScreen, pendingPassword, signOut } from './lib/auth'
import type { Screen } from './lib/auth'
import { cameFromPasswordLink, configured, linkFailed, supabase, tokenLink } from './lib/supabase'
import { Home } from './screens/Home'
import { Login } from './screens/Login'
import { MfaChallenge, MfaEnroll } from './screens/Mfa'
import { ConfirmLink, SetPassword } from './screens/Password'
import { AuthLayout } from './ui'

type User = { id: string; email: string }

export default function App() {
  const [screen, setScreen] = useState<Screen | 'loading'>(tokenLink ? 'confirm-link' : 'loading')
  const [user, setUser] = useState<User | null>(null)
  const [notice, setNotice] = useState<string | null>(linkFailed ? MSG.linkFailed : null)
  // Wylogowanie, które zaczął użytkownik albo licznik bezczynności, nie jest „wygaśnięciem sesji”.
  const expected = useRef(false)

  const advance = useCallback(async () => {
    const next = await nextScreen()
    const { data } = await supabase.auth.getSession()
    const u = data.session?.user
    setUser(u ? { id: u.id, email: u.email ?? '' } : null)
    setScreen(next)
  }, [])

  const leave = useCallback(async (message: string | null) => {
    expected.current = true
    await signOut()
    setUser(null)
    setNotice(message)
    setScreen('login')
  }, [])

  useEffect(() => {
    if (!configured) return
    if (cameFromPasswordLink) pendingPassword.set()

    const { data } = supabase.auth.onAuthStateChange((event) => {
      // Zdarzenie wylogowania, którego nie zaczęła ta karta: token odświeżania wygasł albo został unieważniony.
      if (event === 'SIGNED_OUT' && !expected.current) {
        setUser(null)
        setNotice(MSG.sessionExpired)
        setScreen('login')
      }
      if (event === 'SIGNED_OUT') expected.current = false
    })

    if (!tokenLink) void advance()

    return () => data.subscription.unsubscribe()
  }, [advance])

  // Bezczynność: po INACTIVITY_MS bez ruchu wskaźnika i klawiatury kończymy sesję.
  useEffect(() => {
    if (screen !== 'home') return
    let timer = window.setTimeout(() => void leave(MSG.sessionExpired), INACTIVITY_MS)
    const reset = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void leave(MSG.sessionExpired), INACTIVITY_MS)
    }
    window.addEventListener('pointerdown', reset)
    window.addEventListener('keydown', reset)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointerdown', reset)
      window.removeEventListener('keydown', reset)
    }
  }, [screen, leave])

  const next = () => {
    setNotice(null)
    void advance()
  }

  if (!configured) {
    return (
      <AuthLayout title="Aplikacja nie jest skonfigurowana">
        <p>Brakuje adresu projektu Supabase albo klucza publicznego. Opis ustawień jest w pliku app/README.md.</p>
      </AuthLayout>
    )
  }

  switch (screen) {
    case 'loading':
      return <main className="auth" aria-busy="true" />
    case 'confirm-link':
      return tokenLink ? (
        <ConfirmLink
          tokenHash={tokenLink.tokenHash}
          type={tokenLink.type}
          onDone={next}
          onFailed={() => {
            setNotice(MSG.linkFailed)
            setScreen('login')
          }}
        />
      ) : null
    case 'set-password':
      return <SetPassword onDone={next} onBack={() => void leave(null)} />
    case 'mfa-challenge':
      return <MfaChallenge onDone={next} onBack={() => void leave(null)} />
    case 'mfa-enroll':
      return <MfaEnroll onDone={next} onBack={() => void leave(null)} />
    case 'home':
      return user ? <Home userId={user.id} email={user.email} onSignOut={() => void leave(null)} /> : null
    default:
      return <Login notice={notice} onDone={next} />
  }
}
