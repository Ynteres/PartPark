import { useEffect, useState } from 'react'
import { MSG } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Alert, ProductList } from '../ui'
import type { ProductRow } from '../ui'

type Account = { user_id: string; email: string | null; is_administrator: boolean; is_client: boolean; producer_id: string | null }
type Producer = { id: string; name: string }
type Data = { accounts: Account[]; producers: Producer[]; products: ProductRow[] }

const ACCOUNT_COLUMNS = 'user_id, email, is_administrator, is_client, producer_id'
const noRole = (a: Account) => !a.is_administrator && !a.is_client && !a.producer_id
// Na górze konta, które czekają na rolę, na dole administratorzy.
const order = (a: Account) => (noRole(a) ? 0 : a.is_administrator ? 2 : 1)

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
    .sort((x, y) => order(x.a) - order(y.a) || x.i - y.i)
    .map((x) => x.a)
  return { accounts: sorted, producers: producers.data, products: products.data as unknown as ProductRow[] }
}

/** Role konta jako podpisy pigułek. Konto może mieć kilka ról naraz. */
function roleLabels(account: Account, producers: Producer[]): string[] {
  const labels: string[] = []
  if (account.is_administrator) labels.push('Administrator platformy')
  if (account.producer_id) {
    const producer = producers.find((p) => p.id === account.producer_id)
    labels.push(producer ? `Producent · ${producer.name}` : 'Producent')
  }
  if (account.is_client) labels.push('Klient')
  return labels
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
  const [client, setClient] = useState(account.is_client)
  const [producer, setProducer] = useState(account.producer_id !== null)
  const [producerId, setProducerId] = useState(account.producer_id ?? '')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const name = account.email ?? account.user_id
  const labels = roleLabels(account, producers)
  const next = { is_client: client, producer_id: producer ? producerId || null : null }
  const changed = next.is_client !== account.is_client || next.producer_id !== account.producer_id
  const complete = !producer || producerId !== ''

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
        <span className="acc-tags">
          {labels.length ? (
            labels.map((l) => (
              <span key={l} className="tag ok">
                {l}
              </span>
            ))
          ) : (
            <span className="tag">Bez roli</span>
          )}
        </span>
      </div>
      <fieldset className="acc-roles" disabled={busy}>
        <legend>Role konta</legend>
        <label>
          <input
            type="checkbox"
            aria-label={`Klient: konto ${name}`}
            checked={client}
            onChange={(e) => {
              setClient(e.target.checked)
              setSaved(false)
            }}
          />
          Klient
        </label>
        <label>
          <input
            type="checkbox"
            aria-label={`Producent: konto ${name}`}
            checked={producer}
            disabled={!producers.length}
            onChange={(e) => {
              setProducer(e.target.checked)
              setSaved(false)
            }}
          />
          Producent
        </label>
      </fieldset>
      {producer && (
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
      {account.is_administrator && (
        <p className="acc-note">
          {own ? 'To Twoje konto. ' : ''}Roli administratora nie zmienisz w aplikacji. Role Klient i Producent możesz
          temu kontu dopisać.
        </p>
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
export function Admin({ userId, onOwnRolesChanged }: { userId: string; onOwnRolesChanged: () => void }) {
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

  const count = (is: (a: Account) => boolean) => data.accounts.filter(is).length
  const replace = (account: Account) => {
    setData((d) => d && { ...d, accounts: d.accounts.map((a) => (a.user_id === account.user_id ? account : a)) })
    // Zmiana ról własnego konta: nagłówek ma od razu pokazać albo schować przełącznik perspektywy.
    if (account.user_id === userId) onOwnRolesChanged()
  }

  return (
    <section>
      <h1>Administracja platformy</h1>
      <p className="lead">
        Nadajesz tu kontom role Klient i Producent. Konto może mieć kilka ról naraz. Nowe konto zapraszasz w panelu
        Supabase. Po zaproszeniu pojawia się na tej liście bez roli.
      </p>
      <dl className="tiles">
        <div>
          <dt>Klienci</dt>
          <dd>{count((a) => a.is_client)}</dd>
        </div>
        <div>
          <dt>Producenci (konta)</dt>
          <dd>{count((a) => a.producer_id !== null)}</dd>
        </div>
        <div>
          <dt>Administratorzy</dt>
          <dd>{count((a) => a.is_administrator)}</dd>
        </div>
        <div>
          <dt>Bez roli</dt>
          <dd>{count(noRole)}</dd>
        </div>
      </dl>
      <h2>Konta i role</h2>
      <p className="lead">
        Klient widzi wszystkie opublikowane produkty. Producent widzi tylko produkty i dane swojego producenta. Konto z
        kilkoma rolami widzi to, na co pozwala każda z nich, i wybiera perspektywę w nagłówku. Konto bez roli nie widzi
        żadnych danych.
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
