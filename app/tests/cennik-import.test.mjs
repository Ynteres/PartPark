// Testy w bazie: cennik (publikacja cen, historia) i nowy produkt z importu (szkic, elementy, usuwanie).
// Osobna baza testowa w pamięci: migracje i seed.sql. Każda próba jest wycofywana.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'supabase')
const db = new PGlite()
const U = {
  klient: '00000000-0000-4000-8000-000000000301',
  producentB: '00000000-0000-4000-8000-000000000302',
  producentD: '00000000-0000-4000-8000-000000000303',
  admin: '00000000-0000-4000-8000-000000000304',
  bezRoli: '00000000-0000-4000-8000-000000000305',
}
const ID = {}

before(async () => {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant usage on schema auth, public to anon, authenticated;
  `)
  for (const file of readdirSync(join(root, 'migrations')).sort()) {
    await db.exec(readFileSync(join(root, 'migrations', file), 'utf8'))
  }
  await db.exec(readFileSync(join(root, 'seed.sql'), 'utf8'))
  await db.exec(`
    insert into auth.users (id, email) values
      ('${U.klient}', 'klient@partpark.example'), ('${U.producentB}', 'producent-b@partpark.example'),
      ('${U.producentD}', 'producent-d@partpark.example'), ('${U.admin}', 'administrator@partpark.example'),
      ('${U.bezRoli}', 'bez-roli@partpark.example');
    update public.profiles set role = 'klient' where user_id = '${U.klient}';
    update public.profiles set role = 'administrator' where user_id = '${U.admin}';
    update public.profiles set role = 'producent', producer_id = (select id from public.producers where name = 'Producent B') where user_id = '${U.producentB}';
    update public.profiles set role = 'producent', producer_id = (select id from public.producers where name = 'Producent D') where user_id = '${U.producentD}';
  `)
  const one = async (sql) => (await db.query(sql)).rows[0]
  ID.pompa = (await one(`select id from public.products where code = 'HT-50-160'`)).id
  ID.indeksD = (await one(`select s.code from public.service_items s join public.producers p on p.id = s.producer_id where p.name = 'Producent D' order by s.code limit 1`)).code
  ID.indeksB = (await one(`select s.code from public.service_items s join public.producers p on p.id = s.producer_id where p.name = 'Producent B' order by s.code limit 1`)).code
})

async function jako(claims, fn) {
  let wynik
  await db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims ?? {})])
    await tx.exec(`set local role ${claims ? 'authenticated' : 'anon'}`)
    try {
      wynik = await fn(tx)
    } catch (e) {
      wynik = e
    }
    await tx.rollback()
  })
  if (wynik instanceof Error) throw wynik
  return wynik
}
const token = (sub, aal = 'aal2') => ({ sub, aal, role: 'authenticated' })
const przelacz = (tx, claims) => tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
const ceny = async (tx, lista) => (await tx.query(`select public.publish_prices($1::jsonb) as wersja`, [JSON.stringify(lista)])).rows[0].wersja
const POZOSTALI = () => [token(U.klient), token(U.admin), token(U.bezRoli)]
const ELEMENTY = [
  { key: 'e1', name: 'Platforma', explode: [0, 0.2, 0], geometry: [{ t: 'box', a: [0.8, 0.03, 0.5], c: '#336699', p: [0, 0.16, 0] }] },
  { key: 'e2', name: 'Uchwyt', explode: [-0.2, 0.1, 0], geometry: [{ t: 'cyl', a: [0.014, 0.014, 0.7], c: '#999999', p: [-0.38, 0.5, 0] }] },
]

test('publikacja cennika zmienia ceny części i indeksów, nadaje wersję i zapisuje historię', async () => {
  const wynik = await jako(token(U.producentD), async (tx) => {
    const v1 = await ceny(tx, [{ code: 'HT-50-02', price_net: 724.5 }, { code: ID.indeksD, price_net: 1.234 }, { code: 'HT-50-03', price_net: 385 }])
    const v2 = await ceny(tx, [{ code: 'HT-50-02', price_net: 700 }])
    const historia = (await tx.query(`
      select l.version, c.code, c.old_price::float8 as bylo, c.new_price::float8 as jest, l.published_on = current_date as dzisiaj
      from public.price_changes c join public.price_lists l on l.id = c.price_list_id where c.code = 'HT-50-02' order by l.version`)).rows
    const zmiany = (await tx.query(`select count(*)::int as n from public.price_changes`)).rows[0].n
    await przelacz(tx, token(U.klient))
    const klient = {
      wirnik: (await tx.query(`select price_net::float8 as cena from public.parts where index_code = 'HT-50-02'`)).rows[0].cena,
      indeks: (await tx.query(`select s.price_net::float8 as cena from public.service_items s join public.producers p on p.id = s.producer_id where p.name = 'Producent D' and s.code = $1`, [ID.indeksD])).rows[0].cena,
      cenniki: (await tx.query(`select 1 from public.price_lists`)).rows.length,
      historia: (await tx.query(`select 1 from public.price_changes`)).rows.length,
    }
    return { v1, v2, historia, zmiany, klient }
  })
  assert.deepEqual(wynik, {
    v1: 1,
    v2: 2,
    historia: [
      { version: 1, code: 'HT-50-02', bylo: 690, jest: 724.5, dzisiaj: true },
      { version: 2, code: 'HT-50-02', bylo: 724.5, jest: 700, dzisiaj: true },
    ],
    // Wiersz bez zmiany ceny (HT-50-03 za 385) nie trafia do historii; cena indeksu jest zaokrąglona do groszy.
    zmiany: 3,
    klient: { wirnik: 700, indeks: 1.23, cenniki: 0, historia: 0 },
  })
})

test('cennik: nieznany indeks, cudzy indeks, błędna cena i brak zmian zatrzymują publikację', async () => {
  const proba = (lista) => jako(token(U.producentD), (tx) => ceny(tx, lista))
  await assert.rejects(proba([{ code: 'NIE-MA', price_net: 1 }]), /Nieznany indeks: NIE-MA/)
  await assert.rejects(proba([{ code: ID.indeksB, price_net: 1 }]), /Nieznany indeks/)
  await assert.rejects(proba([{ code: 'HT-50-02', price_net: -1 }]), /błędną ceną/)
  await assert.rejects(proba([{ code: 'HT-50-02' }]), /błędną ceną/)
  await assert.rejects(proba([{ code: 'HT-50-02', price_net: 690 }]), /Nie ma zmian cen/)
  await assert.rejects(proba([]), /Nie ma zmian cen/)
  await assert.rejects(proba([{ code: 'HT-50-02', price_net: 1 }, { code: 'HT-50-02', price_net: 2 }]), /price_changes/)
  assert.equal((await db.query(`select count(*)::int as n from public.price_lists`)).rows[0].n, 0)
})

test('cennik publikuje tylko producent z drugim składnikiem; historii cudzego producenta nie widać', async () => {
  for (const claims of POZOSTALI()) {
    await assert.rejects(jako(claims, (tx) => ceny(tx, [{ code: 'HT-50-02', price_net: 1 }])), /nie może opublikować cennika/, claims.sub)
  }
  await assert.rejects(jako(token(U.producentD, 'aal1'), (tx) => ceny(tx, [{ code: 'HT-50-02', price_net: 1 }])), /drugim składnikiem/)
  await assert.rejects(jako(null, (tx) => ceny(tx, [{ code: 'HT-50-02', price_net: 1 }])), /permission denied/)
  const b = await jako(token(U.producentD), async (tx) => {
    await ceny(tx, [{ code: 'HT-50-02', price_net: 701 }])
    await przelacz(tx, token(U.producentB))
    const cudze = (await tx.query(`select 1 from public.price_lists`)).rows.length + (await tx.query(`select 1 from public.price_changes`)).rows.length
    await przelacz(tx, token(U.admin))
    const admin = (await tx.query(`select 1 from public.price_lists`)).rows.length
    return { cudze, admin }
  })
  assert.deepEqual(b, { cudze: 0, admin: 0 })
  for (const sql of [`insert into public.price_lists (producer_id, version) select id, 9 from public.producers limit 1`, `update public.price_changes set new_price = 1`, `delete from public.price_lists`]) {
    await assert.rejects(jako(token(U.producentD), (tx) => tx.query(sql)), /permission denied/, sql)
  }
})

test('import: szkic z elementami widzi tylko jego producent, a po zatwierdzeniu części i publikacji także klient', async () => {
  const wynik = await jako(token(U.producentB), async (tx) => {
    const id = (await tx.query(`select public.import_model(' WP-300 ', ' Wózek platformowy WP 300 ') as id`)).rows[0].id
    const dodane = (await tx.query(`select public.import_parts($1, $2::jsonb) as n`, [id, JSON.stringify(ELEMENTY)])).rows[0].n
    const szkic = (await tx.query(`select code, name, sbom_version from public.products where id = $1`, [id])).rows[0]
    const elementy = (await tx.query(`select key, name, group_name, is_spare, sort_order, explode from public.parts where product_id = $1 order by sort_order`, [id])).rows
    await przelacz(tx, token(U.klient))
    const klientPrzed = (await tx.query(`select 1 from public.products where id = $1`, [id])).rows.length + (await tx.query(`select 1 from public.parts where product_id = $1`, [id])).rows.length
    await przelacz(tx, token(U.producentD))
    const innyProducent = (await tx.query(`select 1 from public.products where id = $1`, [id])).rows.length
    await przelacz(tx, token(U.producentB))
    const platforma = (await tx.query(`select id from public.parts where product_id = $1 and key = 'e1'`, [id])).rows[0].id
    await tx.query(`insert into public.sbom_drafts (product_id, changes) values ($1, $2::jsonb)`, [id, JSON.stringify({ [platforma]: { is_spare: true, index_code: 'WP-300-01', price_net: 420 } })])
    const wersja = (await tx.query(`select public.publish_sbom($1) as v`, [id])).rows[0].v
    await przelacz(tx, token(U.klient))
    const klientPo = (await tx.query(`select name, is_spare, price_net::float8 as cena from public.parts where product_id = $1 order by sort_order`, [id])).rows
    return { dodane, szkic, elementy, klientPrzed, innyProducent, wersja, klientPo }
  })
  assert.deepEqual(wynik, {
    dodane: 2,
    szkic: { code: 'WP-300', name: 'Wózek platformowy WP 300', sbom_version: null },
    elementy: [
      { key: 'e1', name: 'Platforma', group_name: 'Import STEP', is_spare: false, sort_order: 1, explode: [0, 0.2, 0] },
      { key: 'e2', name: 'Uchwyt', group_name: 'Import STEP', is_spare: false, sort_order: 2, explode: [-0.2, 0.1, 0] },
    ],
    klientPrzed: 0,
    innyProducent: 0,
    wersja: 1,
    klientPo: [
      { name: 'Platforma', is_spare: true, cena: 420 },
      { name: 'Uchwyt', is_spare: false, cena: null },
    ],
  })
  assert.equal((await db.query(`select count(*)::int as n from public.products`)).rows[0].n, 3)
})

test('import: powtórzony kod, puste dane, cudzy szkic, opublikowany produkt i błędne elementy są odrzucane', async () => {
  const b = (fn) => jako(token(U.producentB), fn)
  await assert.rejects(b((tx) => tx.query(`select public.import_model('PT-2500', 'Duplikat')`)), /już istnieje/)
  await assert.rejects(b((tx) => tx.query(`select public.import_model('', 'Bez kodu')`)), /Podaj kod produktu/)
  await assert.rejects(b((tx) => tx.query(`select public.import_model('X', '')`)), /Podaj kod produktu/)
  // Elementów nie da się dopisać do opublikowanego produktu ani do szkicu innego producenta.
  const wozek = (await db.query(`select id from public.products where code = 'PT-2500'`)).rows[0].id
  await assert.rejects(b((tx) => tx.query(`select public.import_parts($1, $2::jsonb)`, [wozek, JSON.stringify(ELEMENTY)])), /tylko do własnego szkicu/)
  await assert.rejects(
    b(async (tx) => {
      const id = (await tx.query(`select public.import_model('WP-300', 'Wózek') as id`)).rows[0].id
      await przelacz(tx, token(U.producentD))
      return tx.query(`select public.import_parts($1, $2::jsonb)`, [id, JSON.stringify(ELEMENTY)])
    }),
    /tylko do własnego szkicu/,
  )
  const zle = [[{ key: '', name: 'x', explode: [0, 0, 0], geometry: [] }], [{ key: 'a', name: 'x', explode: [0, 0], geometry: [] }], [{ key: 'a', name: 'x', explode: [0, 0, 0], geometry: {} }], []]
  for (const elementy of zle) {
    await assert.rejects(
      b(async (tx) => {
        const id = (await tx.query(`select public.import_model('WP-300', 'Wózek') as id`)).rows[0].id
        return tx.query(`select public.import_parts($1, $2::jsonb)`, [id, JSON.stringify(elementy)])
      }),
      /błędne dane|Brak elementów/,
      JSON.stringify(elementy),
    )
  }
  for (const claims of [...POZOSTALI(), token(U.producentB, 'aal1')]) {
    await assert.rejects(jako(claims, (tx) => tx.query(`select public.import_model('Z-1', 'Model')`)), /nie może zmieniać modeli|drugim składnikiem/, claims.sub)
  }
  await assert.rejects(jako(null, (tx) => tx.query(`select public.import_model('Z-1', 'Model')`)), /permission denied/)
})

test('usunąć można tylko własny szkic: opublikowany produkt i cudzy szkic zostają', async () => {
  const wynik = await jako(token(U.producentB), async (tx) => {
    const id = (await tx.query(`select public.import_model('WP-300', 'Wózek') as id`)).rows[0].id
    await tx.query(`select public.import_parts($1, $2::jsonb)`, [id, JSON.stringify(ELEMENTY)])
    await przelacz(tx, token(U.producentD))
    let cudzy = 'usunięty'
    await tx.query('savepoint s')
    try {
      await tx.query(`select public.delete_draft_model($1)`, [id])
    } catch (e) {
      cudzy = e.message
      await tx.query('rollback to savepoint s')
    }
    await przelacz(tx, token(U.producentB))
    await tx.query(`select public.delete_draft_model($1)`, [id])
    return { cudzy, zostalo: (await tx.query(`select 1 from public.parts where product_id = $1`, [id])).rows.length }
  })
  assert.match(wynik.cudzy, /tylko własny szkic/)
  assert.equal(wynik.zostalo, 0)
  const wozek = (await db.query(`select id from public.products where code = 'PT-2500'`)).rows[0].id
  await assert.rejects(jako(token(U.producentB), (tx) => tx.query(`select public.delete_draft_model($1)`, [wozek])), /tylko własny szkic/)
  for (const claims of POZOSTALI()) {
    await assert.rejects(jako(claims, (tx) => tx.query(`select public.delete_draft_model($1)`, [wozek])), /nie może zmieniać modeli/, claims.sub)
  }
  assert.equal((await db.query(`select count(*)::int as n from public.parts where product_id = $1`, [wozek])).rows[0].n, 10)
})
