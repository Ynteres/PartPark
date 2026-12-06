import { useEffect, useState } from 'react'
import { MSG } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Alert, ProductList } from '../ui'
import type { ProductRow } from '../ui'

type Role = 'klient' | 'producent' | 'administrator'
/** Wartość listy „Rola”: pusty napis oznacza konto bez roli. Administratora tu nie ma. */
type Choice = '' | 'klient' | 'producent'
type Account = { user_id: string; email: string | null; role: Role | null; producer_id: string | null }
type Producer = { id: string; name: string }
type Data = { accounts: Account[]; producers: Producer[]; products: ProductRow[] }

const ACCOUNT_COLUMNS = 'user_id, email, role, producer_id'
// Na górze konta, które czekają na rolę, na dole administratorzy.
const ORDER: Record<string, number> = { '': 0, klient: 1, producent: 1, administrator: 2 }

async function load(): Promise<Data> {
  const [accounts, producers, products] = await Promise.all([
    supabase.from('profiles').select(ACCOUNT_COLUMNS).order('email'),
    supabase.from('producers').select('id, name').order('name'),
    supabase.from('products').select('id, code, name, producers(name)').order('name'),
  ])
  if (accounts.error) throw accounts.error
  if (producers.error) throw producers.error
  if (products.error) throw products.error
  const sorted = (accounts.data as Account[])
    .map((a, i) => ({ a, i }))
    .sort((x, y) => ORDER[x.a.role ?? ''] - ORDER[y.a.role ?? ''] || x.i - y.i)
    .map((x) => x.a)
  return { accounts: sorted, producers: producers.data, products: products.data as unknown as ProductRow[] }
}

function roleLabel(account: Account, producers: Producer[]): string {
  if (account.role === 'administrator') return 'Administrator platformy'
  if (account.role === 'klient') return 'Klient'
  if (account.role === 'producent') {
    const producer = producers.find((p) => p.id === account.producer_id)
    return producer ? `Producent · ${producer.name}` : 'Producent'
  }
  return 'Bez roli'
}

function AccountRow({
  account,
  producers,
  own,
  onSaved,
}: {
  account: Account
  producers: Producer[]
  own: boolean
  onSaved: (account: Account) => void
}) {
  const [role, setRole] = useState<Choice>(account.role === 'klient' || account.role === 'producent' ? account.role : '')
  const [producerId, setProducerId] = useState(account.producer_id ?? '')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const name = account.email ?? account.user_id
  const next = { role: role || null, producer_id: role === 'producent' ? producerId || null : null }
  const changed = next.role !== account.role || next.producer_id !== account.producer_id
  const complete = role !== 'producent' || producerId !== ''

  async function save() {
    setBusy(true)
    setSaved(false)
    setError(null)
    // Baza przyjmie zmianę tylko od administratora z drugim składnikiem. Zero wierszy w odpowiedzi to odmowa.
    const result = await supabase.from('profiles').update(next).eq('user_id', account.user_id).select(ACCOUNT_COLUMNS)
    setBusy(false)
    if (result.error || result.data.length !== 1) {
      setError(MSG.roleNotSaved)
      return
    }
    setSaved(true)
    onSaved(result.data[0] as Account)
  }

  return (
    <li>
      <div className="acc-id">
        <b title={name}>{name}</b>
        <span className={account.role ? 'tag ok' : 'tag'}>{roleLabel(account, producers)}</span>
      </div>
      {account.role === 'administrator' ? (
        <p className="acc-note">
          {own ? 'To Twoje konto. ' : ''}Roli administratora nie zmienisz w aplikacji.
        </p>
      ) : (
        <>
          <div className="field acc-role">
            <label htmlFor={`rola-${account.user_id}`}>Rola</label>
            <select
              id={`rola-${account.user_id}`}
              aria-label={`Rola konta ${name}`}
              value={role}
              disabled={busy}
              onChange={(e) => {
                setRole(e.target.value as Choice)
                setSaved(false)
              }}
            >
              <option value="">Bez roli</option>
              <option value="klient">Klient</option>
              <option value="producent" disabled={!producers.length}>
                Producent
              </option>
            </select>
          </div>
          {role === 'producent' && (
            <div className="field acc-prod">
              <label htmlFor={`producent-${account.user_id}`}>Producent</label>
              <select
                id={`producent-${account.user_id}`}
                aria-label={`Producent konta ${name}`}
                value={producerId}
                disabled={busy}
                onChange={(e) => {
                  setProducerId(e.target.value)
                  setSaved(false)
                }}
              >
                <option value="" disabled>
                  Wybierz producenta
                </option>
                {producers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button type="button" className="secondary sm acc-save" disabled={busy || !changed || !complete} onClick={save}>
            {busy ? 'Zapisuję…' : 'Zapisz'}
          </button>
        </>
      )}
      {saved && !changed && (
        <p className="acc-msg acc-ok" role="status">
          Zapisano.
        </p>
      )}
      {error && (
        <div className="acc-msg">
          <Alert>{error}</Alert>
        </div>
      )}
    </li>
  )
}

/** Panel administratora PartPark: role kont i stan platformy. O tym, co wolno zapisać, decyduje baza. */
export function Admin({ userId }: { userId: string }) {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    load().then(
      (d) => current && setData(d),
      () => current && setError(MSG.dataFailed),
    )
    return () => {
      current = false
    }
  }, [])

  if (error) return <Alert>{error}</Alert>
  if (!data) return <p className="empty">Wczytuję…</p>

  const count = (role: Role | null) => data.accounts.filter((a) => a.role === role).length
  const replace = (account: Account) =>
    setData((d) => d && { ...d, accounts: d.accounts.map((a) => (a.user_id === account.user_id ? account : a)) })

  return (
    <section>
      <h1>Administracja platformy</h1>
      <p className="lead">
        Nadajesz tu rolę każdemu kontu: Klient albo Producent. Nowe konto zapraszasz w panelu Supabase. Po zaproszeniu
        pojawia się na tej liście bez roli.
      </p>
      <dl className="tiles">
        <div>
          <dt>Klienci</dt>
          <dd>{count('klient')}</dd>
        </div>
        <div>
          <dt>Producenci (konta)</dt>
          <dd>{count('producent')}</dd>
        </div>
        <div>
          <dt>Administratorzy</dt>
          <dd>{count('administrator')}</dd>
        </div>
        <div>
          <dt>Bez roli</dt>
          <dd>{count(null)}</dd>
        </div>
      </dl>
      <h2>Konta i role</h2>
      <p className="lead">
        Klient widzi wszystkie opublikowane produkty. Producent widzi tylko produkty i dane swojego producenta. Konto bez
        roli nie widzi żadnych danych.
      </p>
      <ul className="accounts">
        {data.accounts.map((a) => (
          <AccountRow
            key={a.user_id}
            account={a}
            producers={data.producers}
            own={a.user_id === userId}
            onSaved={replace}
          />
        ))}
      </ul>
      <h2>Wszystkie produkty</h2>
      <ProductList products={data.products} empty="W bazie nie ma jeszcze żadnego produktu." />
    </section>
  )
}
