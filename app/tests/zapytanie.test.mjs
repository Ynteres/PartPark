// Testy w bazie: dane do zapytania ofertowego (adres BOK producenta i domyślne dane firmy klienta).
// Osobna baza testowa w pamięci: migracje i seed.sql. Każda próba jest wycofywana.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'supabase')
const MIGRACJA = '20261207215126_zapytanie_bok_i_dane_firmy.sql'
const U = {
  klient: '00000000-0000-4000-8000-000000000401',
  klient2: '00000000-0000-4000-8000-000000000402',
  producentD: '00000000-0000-4000-8000-000000000403',
  admin: '00000000-0000-4000-8000-000000000404',
  bezRoli: '00000000-0000-4000-8000-000000000405',
}
const FIRMA = ['Serwis testowy', 'Kierownik utrzymania ruchu', '0000000000', '000 000 000', 'serwis@firma.example', 'Hala 1, zakład testowy']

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
const migracje = () => readdirSync(join(root, 'migrations')).sort()
const db = new PGlite()

before(async () => {
  await db.exec(PRZYGOTOWANIE)
  for (const file of migracje()) await db.exec(readFileSync(join(root, 'migrations', file), 'utf8'))
  await db.exec(readFileSync(join(root, 'seed.sql'), 'utf8'))
  await db.exec(`
    insert into auth.users (id, email) values
      ('${U.klient}', 'klient@partpark.example'), ('${U.klient2}', 'klient-2@partpark.example'),
      ('${U.producentD}', 'producent-d@partpark.example'), ('${U.admin}', 'administrator@partpark.example'),
      ('${U.bezRoli}', 'bez-roli@partpark.example');
    update public.profiles set is_client = true where user_id in ('${U.klient}', '${U.klient2}');
    update public.profiles set is_administrator = true where user_id = '${U.admin}';
    update public.profiles set producer_id = (select id from public.producers where name = 'Producent D') where user_id = '${U.producentD}';
    -- Domyślne dane firmy wpisuje administrator PartPark w panelu Supabase, czyli jako właściciel bazy.
    update public.profiles set company_name = '${FIRMA[0]}', contact_person = '${FIRMA[1]}', tax_id = '${FIRMA[2]}',
      phone = '${FIRMA[3]}', contact_email = '${FIRMA[4]}', delivery_address = '${FIRMA[5]}'
      where user_id = '${U.klient}';
  `)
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
const DANE = 'company_name, contact_person, tax_id, phone, contact_email, delivery_address'

test('klient widzi adresy BOK producentów opublikowanych produktów', async () => {
  const rows = await jako(token(U.klient), async (tx) => (await tx.query('select name, bok_email from public.producers order by name')).rows)
  assert.deepEqual(rows, [
    { name: 'Producent B', bok_email: 'bok@producent-b.example' },
    { name: 'Producent C', bok_email: 'bok@producent-c.example' },
    { name: 'Producent D', bok_email: 'bok@producent-d.example' },
  ])
})

test('producent widzi adres BOK tylko swojego producenta, konto bez roli i bez drugiego składnika nic', async () => {
  const producent = await jako(token(U.producentD), async (tx) => (await tx.query('select name, bok_email from public.producers')).rows)
  assert.deepEqual(producent, [{ name: 'Producent D', bok_email: 'bok@producent-d.example' }])
  for (const claims of [token(U.bezRoli), token(U.klient, 'aal1')]) {
    const rows = await jako(claims, async (tx) => (await tx.query('select bok_email from public.producers')).rows)
    assert.equal(rows.length, 0)
  }
  await assert.rejects(jako(null, (tx) => tx.query('select bok_email from public.producers')), /permission denied/)
})

test('klient czyta domyślne dane firmy tylko ze swojego profilu', async () => {
  const own = await jako(token(U.klient), async (tx) => (await tx.query(`select ${DANE} from public.profiles where user_id = $1`, [U.klient])).rows)
  assert.deepEqual(Object.values(own[0]), FIRMA)
  const all = await jako(token(U.klient), async (tx) => (await tx.query(`select user_id from public.profiles`)).rows)
  assert.deepEqual(all, [{ user_id: U.klient }])
  // Drugi klient nie ma jeszcze danych domyślnych: dostaje puste pola, formularz zaczyna od zera.
  const other = await jako(token(U.klient2), async (tx) => (await tx.query(`select ${DANE} from public.profiles`)).rows)
  assert.deepEqual(Object.values(other[0]), [null, null, null, null, null, null])
  const noMfa = await jako(token(U.klient, 'aal1'), async (tx) => (await tx.query(`select ${DANE} from public.profiles`)).rows)
  assert.equal(noMfa.length, 0)
})

test('administrator widzi dane firmy kont; nikt nie zmienia ich z aplikacji', async () => {
  const rows = await jako(token(U.admin), async (tx) => (await tx.query(`select company_name from public.profiles where user_id = $1`, [U.klient])).rows)
  assert.deepEqual(rows, [{ company_name: FIRMA[0] }])
  for (const [kto, cel] of [
    [U.klient, U.klient],
    [U.admin, U.klient],
    [U.producentD, U.producentD],
  ]) {
    await assert.rejects(
      jako(token(kto), (tx) => tx.query(`update public.profiles set delivery_address = 'Inny adres' where user_id = $1`, [cel])),
      /permission denied/,
      `konto ${kto} zmieniło domyślne dane firmy`,
    )
  }
})

test('nikt nie zmienia adresu BOK z aplikacji', async () => {
  for (const kto of [U.klient, U.producentD, U.admin]) {
    await assert.rejects(
      jako(token(kto), (tx) => tx.query(`update public.producers set bok_email = 'inny@firma.example'`)),
      /permission denied/,
      `konto ${kto} zmieniło adres BOK`,
    )
  }
})

test('adres BOK ma postać adresu e-mail, dane firmy mają limit długości', async () => {
  await db.transaction(async (tx) => {
    await assert.rejects(tx.query(`update public.producers set bok_email = 'bez-malpy' where name = 'Producent B'`), /producers_bok_email_format/)
    await tx.rollback()
  })
  await db.transaction(async (tx) => {
    await assert.rejects(tx.query(`update public.profiles set tax_id = repeat('1', 41) where user_id = $1`, [U.klient]), /profiles_tax_id_dlugosc/)
    await tx.rollback()
  })
})

test('migracja w bazie z producentami nadaje im przykładowe adresy BOK, a wcześniejsze migracje działają bez zmian', async () => {
  const pg = new PGlite()
  await pg.exec(PRZYGOTOWANIE)
  for (const file of migracje().filter((f) => f < MIGRACJA)) await pg.exec(readFileSync(join(root, 'migrations', file), 'utf8'))
  // Stan bazy produkcyjnej przed migracją: producenci bez kolumny adresu BOK.
  await pg.exec(`insert into public.producers (name) values ('Producent B'), ('Producent E')`)
  await pg.exec(readFileSync(join(root, 'migrations', MIGRACJA), 'utf8'))
  const { rows } = await pg.query('select name, bok_email from public.producers order by name')
  assert.deepEqual(rows, [
    { name: 'Producent B', bok_email: 'bok@producent-b.example' },
    { name: 'Producent E', bok_email: 'bok@producent-e.example' },
  ])
  await pg.close()
})
