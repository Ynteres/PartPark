// Test przejścia z jednej roli na kilka ról na koncie, na bazie testowej w pamięci (PGlite).
// Odtwarza prawdziwą kolejność: baza z kontami w starym układzie (kolumna `role`), potem migracja
// „kilka ról na koncie”, przy której starsza wersja strony ma nadal działać, a na końcu migracja porządkowa.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'supabase')
const db = new PGlite()
const PRZEJSCIE = '20261206234836_kilka_rol_na_koncie.sql'
const PORZADKI = '20261206234840_kilka_rol_porzadki.sql'
const pliki = readdirSync(join(root, 'migrations')).sort()
const wykonaj = async (lista) => {
  for (const file of lista) await db.exec(readFileSync(join(root, 'migrations', file), 'utf8'))
}

const U = {
  admin: '00000000-0000-4000-8000-000000000001',
  producentD: '00000000-0000-4000-8000-000000000002',
  klient: '00000000-0000-4000-8000-000000000003',
  bezRoli: '00000000-0000-4000-8000-000000000004',
}
const token = (sub, aal = 'aal2') => ({ sub, aal, role: 'authenticated' })

async function jako(claims, fn) {
  let wynik
  await db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
    await tx.exec('set local role authenticated')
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
const produkty = (id) => jako(token(id), async (tx) => (await tx.query('select count(*)::int as n from public.products')).rows[0].n)
const widoki = async () => ({ admin: await produkty(U.admin), producentD: await produkty(U.producentD), klient: await produkty(U.klient), bezRoli: await produkty(U.bezRoli) })
const PRZED = { admin: 3, producentD: 1, klient: 3, bezRoli: 0 }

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
  // Stan sprzed zmiany: konta z jedną rolą w kolumnie `role`.
  await wykonaj(pliki.slice(0, pliki.indexOf(PRZEJSCIE)))
  // seed.sql pasuje do schematu po wszystkich migracjach. Tu baza jest w stanie sprzed migracji ról,
  // więc bez kolumny adresu BOK (dochodzi później, w migracji zapytania): wiersze producentów bez tego pola.
  const seed = readFileSync(join(root, 'seed.sql'), 'utf8').replace('(name, bok_email)', '(name)').replace(/, '[^',]+@[^',]+'\)/g, ')')
  await db.exec(seed)
  await db.exec(`
    insert into auth.users (id, email) values
      ('${U.admin}', 'administrator@partpark.example'),
      ('${U.producentD}', 'producent-d@partpark.example'),
      ('${U.klient}', 'klient@partpark.example'),
      ('${U.bezRoli}', 'bez-roli@partpark.example');
    update public.profiles set role = 'administrator' where user_id = '${U.admin}';
    update public.profiles set role = 'producent', producer_id = (select id from public.producers where name = 'Producent D') where user_id = '${U.producentD}';
    update public.profiles set role = 'klient' where user_id = '${U.klient}';
  `)
})

test('migracja przenosi role kont i nie zmienia tego, co konta widzą', async () => {
  assert.deepEqual(await widoki(), PRZED)
  await wykonaj([PRZEJSCIE])
  const { rows } = await db.query(`
    select email, is_administrator, is_client, producer_id is not null as producent, role::text as role
    from public.profiles order by email`)
  assert.deepEqual(rows, [
    { email: 'administrator@partpark.example', is_administrator: true, is_client: false, producent: false, role: 'administrator' },
    { email: 'bez-roli@partpark.example', is_administrator: false, is_client: false, producent: false, role: null },
    { email: 'klient@partpark.example', is_administrator: false, is_client: true, producent: false, role: 'klient' },
    { email: 'producent-d@partpark.example', is_administrator: false, is_client: false, producent: true, role: 'producent' },
  ])
  assert.deepEqual(await widoki(), PRZED)
})

test('między migracjami starsza wersja strony czyta jedną rolę, ale jej nie zapisze', async () => {
  // Starsza strona pyta o kolumnę `role` własnego profilu.
  const rola = (id) => jako(token(id), async (tx) => (await tx.query(`select role::text as role from public.profiles where user_id = '${id}'`)).rows[0].role)
  assert.equal(await rola(U.admin), 'administrator')
  assert.equal(await rola(U.producentD), 'producent')
  assert.equal(await rola(U.klient), 'klient')
  assert.equal(await rola(U.bezRoli), null)
  // Administrator z dopisaną rolą klienta jest dla starszej strony nadal administratorem.
  await db.query(`update public.profiles set is_client = true where user_id = $1`, [U.admin])
  assert.equal(await rola(U.admin), 'administrator')
  assert.equal(await produkty(U.admin), 3)
  // Kolumna `role` jest tylko do odczytu, także dla administratora i właściciela bazy (wyzwalacz ją przelicza).
  await assert.rejects(
    jako(token(U.admin), (tx) => tx.query(`update public.profiles set role = 'klient' where user_id = '${U.bezRoli}'`)),
    /permission denied/,
  )
  await db.query(`update public.profiles set role = 'klient' where user_id = $1`, [U.bezRoli])
  assert.equal(await rola(U.bezRoli), null)
  // Nowe konto dostaje profil bez roli.
  await db.query(`insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000009', 'nowe@partpark.example')`)
  assert.equal(await rola('00000000-0000-4000-8000-000000000009'), null)
})

test('migracja porządkowa usuwa kolumnę role, a role kont zostają', async () => {
  // Tylko migracja porządkowa: kolejne migracje dodają do profilu własne kolumny (np. dane firmy).
  await wykonaj([PORZADKI])
  const kolumny = (await db.query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'profiles' order by 1`)).rows.map((r) => r.column_name)
  assert.deepEqual(kolumny, ['created_at', 'email', 'is_administrator', 'is_client', 'producer_id', 'role_changed_at', 'role_changed_by', 'user_id'])
  assert.equal((await db.query(`select count(*)::int as n from pg_type where typname = 'app_role'`)).rows[0].n, 0)
  assert.equal((await db.query(`select count(*)::int as n from pg_proc where proname = 'user_role'`)).rows[0].n, 0)
  assert.deepEqual(await widoki(), PRZED)
  // Rola klienta dopisana administratorowi w poprzednim teście przetrwała.
  const admin = (await db.query(`select is_administrator, is_client from public.profiles where user_id = $1`, [U.admin])).rows[0]
  assert.deepEqual(admin, { is_administrator: true, is_client: true })
})
