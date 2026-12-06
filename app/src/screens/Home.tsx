import { useEffect, useState } from 'react'
import { MSG } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Alert, Brand } from '../ui'
import { Admin } from './Admin'
import { Client } from './Client'
import { Studio } from './Studio'

type Role = 'klient' | 'producent' | 'administrator'
type Data = { role: Role | null }

const ROLE_LABEL: Record<Role, string> = {
  klient: 'Klient',
  producent: 'Producent · sBoM Studio',
  administrator: 'Administrator platformy',
}

// Reguły dostępu w bazie zwracają każdej roli tylko jej wiersze, więc zapytania są takie same dla wszystkich.
async function load(userId: string): Promise<Data> {
  const profile = await supabase.from('profiles').select('role').eq('user_id', userId).maybeSingle()
  if (profile.error) throw profile.error
  const role = (profile.data?.role as Role | undefined) ?? null
  // Klient (Client.tsx), producent (Studio.tsx) i administrator (Admin.tsx) mają własne ekrany, które same pobierają dane.
  return { role }
}

/** Pierwszy ekran po zalogowaniu. O jego treści decyduje rola konta zapisana w bazie. */
export function Home({ userId, email, onSignOut }: { userId: string; email: string; onSignOut: () => void }) {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    load(userId).then(
      (d) => current && setData(d),
      () => current && setError(MSG.dataFailed),
    )
    return () => {
      current = false
    }
  }, [userId])

  const role = data?.role ?? null

  const header = (
    <header className="hdr">
      <Brand />
      <span className="who">
        {role && <b>{ROLE_LABEL[role]}</b>}
        <span>{email}</span>
      </span>
      <button type="button" className="secondary" onClick={onSignOut}>
        Wyloguj
      </button>
    </header>
  )

  if (role === 'klient' || role === 'producent') {
    return (
      <div className="app fit">
        {header}
        {role === 'klient' ? <Client /> : <Studio />}
      </div>
    )
  }

  return (
    <div className="app">
      {header}
      <main className="stage">
        <Alert>{error}</Alert>
        {!data && !error && <p className="empty">Wczytuję…</p>}
        {data && !role && (
          <section>
            <h1>Konto bez nadanej roli</h1>
            <p>To konto nie ma jeszcze roli w PartPark. Napisz do administratora PartPark.</p>
          </section>
        )}
        {data && role === 'administrator' && <Admin userId={userId} />}
      </main>
    </div>
  )
}
