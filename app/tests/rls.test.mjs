// Testy reguł dostępu (RLS) na bazie testowej w pamięci (PGlite, czyli Postgres w WebAssembly).
// Ładują prawdziwe pliki z supabase/migrations i supabase/seed.sql. Środowisko Supabase zastępuje mały
// odpowiednik: role `anon` i `authenticated`, tabela auth.users oraz funkcje auth.uid() i auth.jwt(),
// które czytają token z ustawienia `request.jwt.claims`, tak jak w Supabase.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'supabase')
const db = new PGlite()

const U = {
  klientPompa: '00000000-0000-4000-8000-000000000001',
  klientWozek: '00000000-0000-4000-8000-000000000002',
  producentB: '00000000-0000-4000-8000-000000000003',
  producentD: '00000000-0000-4000-8000-000000000004',
  admin: '00000000-0000-4000-8000-000000000005',
  bezProfilu: '00000000-0000-4000-8000-000000000006',
}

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
      ('${U.klientPompa}', 'klient-pompa@partpark.example'),
      ('${U.klientWozek}', 'klient-wozek@partpark.example'),
      ('${U.producentB}', 'producent-b@partpark.example'),
      ('${U.producentD}', 'producent-d@partpark.example'),
      ('${U.admin}', 'administrator@partpark.example'),
      ('${U.bezProfilu}', 'bez-profilu@partpark.example');
    insert into public.profiles (user_id, role, producer_id) values
      ('${U.klientPompa}', 'klient', null),
      ('${U.klientWozek}', 'klient', null),
      ('${U.producentB}', 'producent', (select id from public.producers where name = 'Producent B')),
      ('${U.producentD}', 'producent', (select id from public.producers where name = 'Producent D')),
      ('${U.admin}', 'administrator', null);
    insert into public.client_product_access (client_id, product_id) values
      ('${U.klientPompa}', (select id from public.products where code = 'HT-50-160')),
      ('${U.klientWozek}', (select id from public.products where code = 'PT-2500'));
  `)
})

// Wykonuje zapytania jako dana rola z danym tokenem i zawsze wycofuje transakcję.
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

async function widok(claims) {
  return jako(claims, async (tx) => ({
    produkty: (await tx.query('select code from public.products order by code')).rows.map((r) => r.code),
    producenci: (await tx.query('select name from public.producers order by name')).rows.map((r) => r.name),
    profile: (await tx.query('select user_id from public.profiles')).rows.length,
    dostep: (await tx.query('select client_id from public.client_product_access')).rows.length,
  }))
}

const NIC = { produkty: [], producenci: [], profile: 0, dostep: 0 }

test('klient widzi tylko wskazany produkt, jego producenta, swój profil i swój dostęp', async () => {
  assert.deepEqual(await widok(token(U.klientPompa)), {
    produkty: ['HT-50-160'],
    producenci: ['Producent D'],
    profile: 1,
    dostep: 1,
  })
  assert.deepEqual((await widok(token(U.klientWozek))).produkty, ['PT-2500'])
})

test('producent widzi tylko produkty swojego producenta i nie widzi dostępu klientów', async () => {
  assert.deepEqual(await widok(token(U.producentB)), {
    produkty: ['PT-2500'],
    producenci: ['Producent B'],
    profile: 1,
    dostep: 0,
  })
  assert.deepEqual((await widok(token(U.producentD))).produkty, ['HT-50-160'])
})

test('administrator widzi wszystko', async () => {
  assert.deepEqual(await widok(token(U.admin)), {
    produkty: ['ER-300', 'HT-50-160', 'PT-2500'],
    producenci: ['Producent B', 'Producent C', 'Producent D'],
    profile: 5,
    dostep: 2,
  })
})

test('bez drugiego składnika (aal1) nikt nie widzi żadnego wiersza', async () => {
  for (const id of [U.klientPompa, U.producentB, U.admin]) {
    assert.deepEqual(await widok(token(id, 'aal1')), NIC)
  }
  assert.deepEqual(await widok({ sub: U.admin, role: 'authenticated' }), NIC)
})

test('konto bez profilu nie widzi żadnego wiersza', async () => {
  assert.deepEqual(await widok(token(U.bezProfilu)), NIC)
})

test('niezalogowany (anon) nie ma dostępu do tabel ani do funkcji pomocniczych', async () => {
  for (const sql of [
    'select * from public.products',
    'select * from public.producers',
    'select * from public.profiles',
    'select * from public.client_product_access',
    'select private.user_role()',
  ]) {
    await assert.rejects(jako(null, (tx) => tx.query(sql)), /permission denied/, sql)
  }
})

test('zalogowany użytkownik niczego nie zapisze, także administrator', async () => {
  const proby = [
    [U.klientPompa, `update public.profiles set role = 'administrator' where user_id = '${U.klientPompa}'`],
    [
      U.klientPompa,
      `insert into public.client_product_access (client_id, product_id)
         select '${U.klientPompa}', id from public.products`,
    ],
    [U.producentB, `update public.products set name = 'x'`],
    [U.admin, `insert into public.producers (name) values ('Producent X')`],
    [U.admin, `delete from public.client_product_access`],
    [U.admin, `insert into public.profiles (user_id, role) values ('${U.bezProfilu}', 'administrator')`],
  ]
  for (const [id, sql] of proby) {
    await assert.rejects(jako(token(id), (tx) => tx.query(sql)), /permission denied/, sql)
  }
})

test('dostęp do produktu można nadać tylko kontu klienta', async () => {
  await assert.rejects(
    db.query(
      `insert into public.client_product_access (client_id, product_id)
         select $1, id from public.products where code = 'ER-300'`,
      [U.producentB],
    ),
    /tylko kontu z rolą klient/,
  )
})

test('konto producenta musi mieć producenta, a pozostałe role nie mogą go mieć', async () => {
  await assert.rejects(
    db.query(`insert into public.profiles (user_id, role) values ($1, 'producent')`, [U.bezProfilu]),
    /profiles_producent_ma_producenta/,
  )
  await assert.rejects(
    db.query(
      `insert into public.profiles (user_id, role, producer_id)
         select $1, 'klient', id from public.producers limit 1`,
      [U.bezProfilu],
    ),
    /profiles_producent_ma_producenta/,
  )
})

test('każda tabela w schemacie public ma RLS i politykę wymagającą drugiego składnika', async () => {
  const { rows } = await db.query(`
    select c.relname as tabela,
           c.relrowsecurity as rls,
           exists (
             select 1 from pg_policies p
             where p.schemaname = 'public' and p.tablename = c.relname
               and p.permissive = 'RESTRICTIVE' and p.qual like '%aal2%'
           ) as wymaga_aal2
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
    order by 1
  `)
  assert.deepEqual(
    rows.map((r) => r.tabela),
    ['client_product_access', 'producers', 'products', 'profiles'],
  )
  for (const r of rows) assert.ok(r.rls && r.wymaga_aal2, `tabela ${r.tabela}`)
})
