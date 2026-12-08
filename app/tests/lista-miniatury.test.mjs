// Testy w bazie: lista zapytań (klient widzi swoje, producent zapytania do swojego producenta), status od producenta,
// i miniatury produktów zapisywane przez producenta. Osobna baza testowa w pamięci: migracje i seed.sql.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'supabase')
const U = {
  klient: '00000000-0000-4000-8000-000000000601',
  klient2: '00000000-0000-4000-8000-000000000602',
  producentD: '00000000-0000-4000-8000-000000000603',
  producentB: '00000000-0000-4000-8000-000000000604',
  admin: '00000000-0000-4000-8000-000000000605',
}
const PRZYGOTOWANIE = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant usage on schema auth, public to anon, authenticated;
`
// Mały, poprawny obraz PNG 1×1 w adresie data:.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg=='
const db = new PGlite()
const P = {}
const N = {}
const tresc = (company) => ({ date: '2026-12-08T20:00:00Z', form: { company }, lines: [{ n: 1, code: 'X-1', qty: 1, price: 10 }], total: 10 })

async function jako(claims, fn, commit = false) {
  let wynik
  await db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims ?? {})])
    await tx.exec(`set local role ${claims ? 'authenticated' : 'anon'}`)
    try {
      wynik = await fn(tx)
    } catch (e) {
      wynik = e
    }
    if (!commit || wynik instanceof Error) await tx.rollback()
  })
  if (wynik instanceof Error) throw wynik
  return wynik
}
const token = (sub, aal = 'aal2') => ({ sub, aal, role: 'authenticated' })

before(async () => {
  await db.exec(PRZYGOTOWANIE)
  for (const file of readdirSync(join(root, 'migrations')).sort()) await db.exec(readFileSync(join(root, 'migrations', file), 'utf8'))
  await db.exec(readFileSync(join(root, 'seed.sql'), 'utf8'))
  await db.exec(`
    insert into auth.users (id, email) values
      ('${U.klient}', 'klient@partpark.example'), ('${U.klient2}', 'klient-2@partpark.example'),
      ('${U.producentD}', 'producent-d@partpark.example'), ('${U.producentB}', 'producent-b@partpark.example'),
      ('${U.admin}', 'administrator@partpark.example');
    update public.profiles set is_client = true where user_id in ('${U.klient}', '${U.klient2}');
    update public.profiles set is_administrator = true where user_id = '${U.admin}';
    update public.profiles set producer_id = (select id from public.producers where name = 'Producent D') where user_id = '${U.producentD}';
    update public.profiles set producer_id = (select id from public.producers where name = 'Producent B') where user_id = '${U.producentB}';
  `)
  for (const { id, name } of (await db.query('select id, name from public.producers')).rows) P[name.slice(-1)] = id
  // Dane listy: klient pyta Producentów B i D, klient 2 tylko Producenta D. Zapisane na stałe dla kolejnych testów.
  const utworz = (kto, items) =>
    jako(token(kto), async (tx) => (await tx.query('select * from public.create_rfqs($1::jsonb)', [JSON.stringify(items)])).rows, true)
  const a = await utworz(U.klient, [{ producer_id: P.B, content: tresc('Serwis testowy') }, { producer_id: P.D, content: tresc('Serwis testowy') }])
  const b = await utworz(U.klient2, [{ producer_id: P.D, content: tresc('Firma klienta 2') }])
  N.klientB = a[0].rfq_number
  N.klientD = a[1].rfq_number
  N.klient2D = b[0].rfq_number
})

const lista = (kto) => jako(token(kto), async (tx) => (await tx.query('select rfq_number from public.rfq_sends order by rfq_number')).rows.map((r) => r.rfq_number))

test('każde utworzone zapytanie jest zapisane z treścią i stanem „utworzone”', async () => {
  const { rows } = await db.query(`select rfq_number, status, content ->> 'total' as total, content -> 'form' ->> 'company' as company, offer_status from public.rfq_sends order by rfq_number`)
  assert.equal(rows.length, 3)
  assert.ok(rows.every((r) => r.status === 'utworzone' && r.total === '10' && r.offer_status === null))
  assert.deepEqual(rows.map((r) => r.company).sort(), ['Firma klienta 2', 'Serwis testowy', 'Serwis testowy'])
})

test('klient widzi tylko swoje zapytania, producent tylko zapytania do swojego producenta', async () => {
  assert.deepEqual(await lista(U.klient), [N.klientB, N.klientD].sort())
  assert.deepEqual(await lista(U.klient2), [N.klient2D])
  assert.deepEqual(await lista(U.producentD), [N.klientD, N.klient2D].sort())
  assert.deepEqual(await lista(U.producentB), [N.klientB])
  // Administrator bez roli Klient i Producent nie widzi zapytań; bez drugiego składnika nikt nic nie widzi.
  assert.deepEqual(await lista(U.admin), [])
  assert.deepEqual(await jako(token(U.klient, 'aal1'), async (tx) => (await tx.query('select 1 from public.rfq_sends')).rows), [])
  await assert.rejects(jako(null, (tx) => tx.query('select 1 from public.rfq_sends')), /permission denied/)
})

test('producent ustawia status zapytania do swojego producenta; klient widzi go na liście', async () => {
  await jako(token(U.producentD), (tx) => tx.query(`select public.set_offer_status($1, 'w przygotowaniu')`, [N.klientD]), true)
  const widok = await jako(token(U.klient), async (tx) =>
    (await tx.query('select offer_status, offer_status_at is not null as kiedy from public.rfq_sends where rfq_number = $1', [N.klientD])).rows[0],
  )
  assert.deepEqual(widok, { offer_status: 'w przygotowaniu', kiedy: true })
  await jako(token(U.producentD), (tx) => tx.query(`select public.set_offer_status($1, 'oferta wysłana')`, [N.klientD]), true)
  const { rows } = await db.query('select offer_status, offer_status_by from public.rfq_sends where rfq_number = $1', [N.klientD])
  assert.deepEqual(rows[0], { offer_status: 'oferta wysłana', offer_status_by: U.producentD })
})

test('statusu nie zmieni klient, obcy producent ani konto bez drugiego składnika', async () => {
  for (const [kto, nr] of [
    [U.klient, N.klientD],
    [U.producentB, N.klientD],
    [U.admin, N.klientD],
  ]) {
    await assert.rejects(jako(token(kto), (tx) => tx.query(`select public.set_offer_status($1, 'oferta wysłana')`, [nr])), /nie może zmienić statusu/, `konto ${kto}`)
  }
  await assert.rejects(jako(token(U.producentD, 'aal1'), (tx) => tx.query(`select public.set_offer_status($1, 'w przygotowaniu')`, [N.klient2D])), /drugim składnikiem/)
  await assert.rejects(jako(token(U.producentD), (tx) => tx.query(`select public.set_offer_status($1, 'zamówione')`, [N.klient2D])), /Nieznany status/)
})

test('producent zapisuje miniaturę swojego produktu; obcego produktu i bez prawa nie', async () => {
  const [pompa] = (await db.query(`select id from public.products where code = 'HT-50-160'`)).rows
  const [wozek] = (await db.query(`select id from public.products where code = 'PT-2500'`)).rows
  await jako(token(U.producentD), async (tx) => {
    await tx.query('select public.set_product_thumbnail($1, $2)', [pompa.id, PNG])
    assert.equal((await tx.query('select thumbnail from public.products where id = $1', [pompa.id])).rows[0].thumbnail, PNG)
  })
  for (const [kto, id] of [
    [U.producentD, wozek.id],
    [U.klient, pompa.id],
    [U.admin, pompa.id],
  ]) {
    await assert.rejects(jako(token(kto), (tx) => tx.query('select public.set_product_thumbnail($1, $2)', [id, PNG])), /nie może zmienić miniatury/, `konto ${kto}`)
  }
  await assert.rejects(jako(token(U.producentD), (tx) => tx.query('select public.set_product_thumbnail($1, $2)', [pompa.id, 'javascript:alert(1)'])), /products_thumbnail_format/)
  await assert.rejects(jako(token(U.producentD, 'aal1'), (tx) => tx.query('select public.set_product_thumbnail($1, $2)', [pompa.id, PNG])), /drugim składnikiem/)
})

test('klient czyta miniatury w katalogu, ale ich nie zmienia', async () => {
  await db.exec(`update public.products set thumbnail = '${PNG}' where code = 'HT-50-160'`)
  const rows = await jako(token(U.klient), async (tx) => (await tx.query(`select code, thumbnail from public.products where code = 'HT-50-160'`)).rows)
  assert.deepEqual(rows, [{ code: 'HT-50-160', thumbnail: PNG }])
  await assert.rejects(jako(token(U.klient), (tx) => tx.query(`update public.products set thumbnail = null`)), /permission denied/)
})

test('plik seed-miniatury.sql daje miniatury wszystkim siedmiu produktom danych przykładowych', async () => {
  const pg = new PGlite()
  await pg.exec(PRZYGOTOWANIE)
  for (const file of readdirSync(join(root, 'migrations')).sort()) await pg.exec(readFileSync(join(root, 'migrations', file), 'utf8'))
  for (const file of ['seed.sql', 'seed-rowery.sql', 'seed-miniatury.sql']) await pg.exec(readFileSync(join(root, file), 'utf8'))
  const { rows } = await pg.query(`select count(*)::int as n, count(*) filter (where thumbnail like 'data:image/webp;base64,%')::int as webp from public.products`)
  assert.deepEqual(rows[0], { n: 7, webp: 7 })
  await pg.close()
})
