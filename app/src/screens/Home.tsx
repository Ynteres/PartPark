import { useEffect, useState } from 'react'
import { MSG } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Alert, Brand } from '../ui'
import { Admin } from './Admin'
import { Client } from './Client'
import { Studio } from './Studio'

type Role = 'administrator' | 'producent' | 'klient'
type Data = { roles: Role[]; producerId: string | null }

const ROLE_LABEL: Record<Role, string> = {
  klient: 'Klient',
  producent: 'Producent · sBoM Studio',
  administrator: 'Administrator platformy',
}
// Podpis w przełączniku perspektywy: część stała i dopisek, który znika na wąskim oknie.
const SWITCH_LABEL: Record<Role, [string, string]> = {
  administrator: ['Administrator', ''],
  producent: ['Producent', ' · sBoM Studio'],
  klient: ['Klient', ''],
}
const VIEW_KEY = 'partpark.perspektywa'

// Wybrana perspektywa trzyma się karty przeglądarki, tak jak sesja. Bez pamięci karty aplikacja działa tak samo.
function storedView(): string | null {
  try {
    return window.sessionStorage.getItem(VIEW_KEY)
  } catch {
    return null
  }
}

// Reguły dostępu w bazie zwracają kontu tylko wiersze, do których ma prawo, więc zapytania są takie same dla wszystkich.
async function load(userId: string): Promise<Data> {
  const profile = await supabase.from('profiles').select('is_administrator, is_client, producer_id').eq('user_id', userId).maybeSingle()
  if (profile.error) throw profile.error
  // Konto może mieć kilka ról. Kolejność decyduje, która perspektywa otwiera się pierwsza.
  const roles: Role[] = []
  if (profile.data?.is_administrator) roles.push('administrator')
  if (profile.data?.producer_id) roles.push('producent')
  if (profile.data?.is_client) roles.push('klient')
  // Klient (Client.tsx), producent (Studio.tsx) i administrator (Admin.tsx) mają własne ekrany, które same pobierają dane.
  return { roles, producerId: (profile.data?.producer_id as string | null | undefined) ?? null }
}

/** Pierwszy ekran po zalogowaniu. O jego treści decydują role konta zapisane w bazie i wybrana perspektywa. */
export function Home({ userId, email, onSignOut }: { userId: string; email: string; onSignOut: () => void }) {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [chosen, setChosen] = useState<string | null>(storedView)

  // Rośnie, gdy administrator zmienił role własnego konta: role wczytują się wtedy od nowa.
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let current = true
    load(userId).then(
      (d) => current && setData(d),
      () => current && setError(MSG.dataFailed),
    )
    return () => {
      current = false
    }
  }, [userId, version])

  const roles = data?.roles ?? []
  // Perspektywa spoza ról konta (np. zapamiętana przed zdjęciem roli) nie ma znaczenia.
  const role = roles.find((r) => r === chosen) ?? roles[0] ?? null

  function choose(next: Role) {
    setChosen(next)
    try {
      window.sessionStorage.setItem(VIEW_KEY, next)
    } catch {
      // Bez pamięci karty wybór działa do odświeżenia strony.
    }
  }

  const header = (
    <header className="hdr">
      <Brand />
      {roles.length > 1 && (
        <div className="persp" role="group" aria-label="Perspektywa">
          {roles.map((r) => (
            <button key={r} type="button" aria-pressed={r === role} onClick={() => choose(r)}>
              {SWITCH_LABEL[r][0]}
              {SWITCH_LABEL[r][1] && <span className="persp-more">{SWITCH_LABEL[r][1]}</span>}
            </button>
          ))}
        </div>
      )}
      <span className="who">
        {role && roles.length === 1 && <b>{ROLE_LABEL[role]}</b>}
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
        {role === 'producent' && data?.producerId ? <Studio key="producent" producerId={data.producerId} /> : <Client key="klient" userId={userId} />}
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
        {data && role === 'administrator' && <Admin userId={userId} onOwnRolesChanged={() => setVersion((v) => v + 1)} />}
      </main>
    </div>
  )
}
