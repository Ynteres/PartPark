import { useEffect, useState } from 'react'
import { MSG } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Alert, Brand } from '../ui'

type Role = 'klient' | 'producent' | 'administrator'
type Product = { id: string; code: string; name: string; producers: { name: string } | null }
type Data = { role: Role | null; products: Product[]; accounts: Record<Role, number> | null }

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
  if (!role) return { role: null, products: [], accounts: null }

  const products = await supabase.from('products').select('id, code, name, producers(name)').order('name')
  if (products.error) throw products.error

  let accounts: Data['accounts'] = null
  if (role === 'administrator') {
    const profiles = await supabase.from('profiles').select('role')
    if (profiles.error) throw profiles.error
    accounts = { klient: 0, producent: 0, administrator: 0 }
    for (const p of profiles.data) accounts[p.role as Role] += 1
  }
  return { role, products: products.data as unknown as Product[], accounts }
}

function ProductList({ products, empty }: { products: Product[]; empty: string }) {
  if (!products.length) return <p className="empty">{empty}</p>
  return (
    <ul className="products">
      {products.map((p) => (
        <li key={p.id}>
          <b>{p.name}</b>
          <span>{p.producers?.name}</span>
          <code>{p.code}</code>
        </li>
      ))}
    </ul>
  )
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
  const producer = role === 'producent' ? data?.products[0]?.producers?.name : null

  return (
    <div className="app">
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
      <main className="stage">
        <Alert>{error}</Alert>
        {!data && !error && <p className="empty">Wczytuję…</p>}
        {data && !role && (
          <section>
            <h1>Konto bez nadanej roli</h1>
            <p>To konto nie ma jeszcze roli w PartPark. Napisz do administratora PartPark.</p>
          </section>
        )}
        {data && role === 'klient' && (
          <section>
            <h1>Katalog</h1>
            <p className="lead">Widzisz produkty, do których administrator PartPark nadał Ci dostęp.</p>
            <ProductList
              products={data.products}
              empty="Nie masz jeszcze dostępu do żadnego produktu. Napisz do administratora PartPark."
            />
          </section>
        )}
        {data && role === 'producent' && (
          <section>
            <h1>sBoM Studio · Repozytorium</h1>
            <p className="lead">{producer ? `Produkty producenta: ${producer}.` : 'Produkty Twojego producenta.'}</p>
            <ProductList products={data.products} empty="Twój producent nie ma jeszcze żadnego produktu." />
          </section>
        )}
        {data && role === 'administrator' && data.accounts && (
          <section>
            <h1>Administracja platformy</h1>
            <p className="lead">
              Konta, role i dostęp klientów do produktów nadajesz w panelu Supabase. Tu widzisz stan całej platformy.
            </p>
            <dl className="tiles">
              <div>
                <dt>Klienci</dt>
                <dd>{data.accounts.klient}</dd>
              </div>
              <div>
                <dt>Producenci (konta)</dt>
                <dd>{data.accounts.producent}</dd>
              </div>
              <div>
                <dt>Administratorzy</dt>
                <dd>{data.accounts.administrator}</dd>
              </div>
            </dl>
            <h2>Wszystkie produkty</h2>
            <ProductList products={data.products} empty="W bazie nie ma jeszcze żadnego produktu." />
          </section>
        )}
      </main>
    </div>
  )
}
