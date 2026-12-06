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

// Dane ścieżki klienta: części, komplety i indeksy serwisowe widoczne dla danego tokenu.
async function czesci(claims) {
  return jako(claims, async (tx) => ({
    produkty: (
      await tx.query(
        `select distinct pr.code from public.parts p join public.products pr on pr.id = p.product_id order by 1`,
      )
    ).rows.map((r) => r.code),
    czesci: (await tx.query('select id from public.parts')).rows.length,
    komplety: (await tx.query('select id from public.part_kit_items')).rows.length,
    indeksy: (await tx.query('select id from public.service_items')).rows.length,
  }))
}

const BEZ_CZESCI = { produkty: [], czesci: 0, komplety: 0, indeksy: 0 }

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

test('dane pilotażu: 25 części zamiennych, wirnik pompy z kompletem za 1099,40 zł', async () => {
  const { rows } = await db.query(`
    select count(*) filter (where is_spare)::int as zamienne, count(*)::int as elementy from public.parts`)
  assert.deepEqual(rows[0], { zamienne: 25, elementy: 32 })
  const kit = await db.query(`
    select p.price_net + sum(k.quantity * coalesce(s.price_net, kp.price_net)) as razem, count(*)::int as pozycje
    from public.parts p
    join public.part_kit_items k on k.part_id = p.id
    left join public.service_items s on s.id = k.service_item_id
    left join public.parts kp on kp.id = k.kit_part_id
    where p.key = 'imp'
    group by p.price_net`)
  assert.equal(Number(kit.rows[0].razem), 1099.4)
  assert.equal(kit.rows[0].pozycje, 4)
})

test('klient widzi części, komplety i indeksy tylko wskazanego produktu', async () => {
  const pompa = await czesci(token(U.klientPompa))
  assert.deepEqual(pompa.produkty, ['HT-50-160'])
  assert.equal(pompa.czesci, 10)
  const wozek = await czesci(token(U.klientWozek))
  assert.deepEqual(wozek.produkty, ['PT-2500'])
  assert.equal(wozek.czesci, 10)
  // Indeksy serwisowe: tylko te z kompletów widocznych części, w cenniku tego producenta.
  const indeksy = await jako(token(U.klientPompa), async (tx) =>
    (
      await tx.query(
        `select distinct pr.name from public.service_items s join public.producers pr on pr.id = s.producer_id`,
      )
    ).rows.map((r) => r.name),
  )
  assert.deepEqual(indeksy, ['Producent D'])
  assert.ok(pompa.komplety > 0 && pompa.indeksy > 0)
  assert.notEqual(pompa.komplety, wozek.komplety)
})

test('klient nie widzi produktu bez opublikowanej wersji sBoM ani jego części', async () => {
  await db.exec(`
    insert into public.products (producer_id, code, name)
      select id, 'HT-ROBOCZY', 'Model roboczy' from public.producers where name = 'Producent D';
    insert into public.parts (product_id, key, group_name, name)
      select id, 'x', 'Grupa', 'Element roboczy' from public.products where code = 'HT-ROBOCZY';
    insert into public.client_product_access (client_id, product_id)
      select '${U.klientPompa}', id from public.products where code = 'HT-ROBOCZY';
  `)
  try {
    const klient = await czesci(token(U.klientPompa))
    assert.deepEqual(klient.produkty, ['HT-50-160'])
    assert.equal(klient.czesci, 10)
    assert.deepEqual((await widok(token(U.klientPompa))).produkty, ['HT-50-160'])
    assert.deepEqual((await widok(token(U.producentD))).produkty, ['HT-50-160', 'HT-ROBOCZY'])
    assert.equal((await czesci(token(U.producentD))).czesci, 11)
  } finally {
    await db.exec(`delete from public.products where code = 'HT-ROBOCZY'`)
  }
})

test('producent widzi części i indeksy swojego producenta, administrator wszystkie', async () => {
  const b = await czesci(token(U.producentB))
  assert.deepEqual(b.produkty, ['PT-2500'])
  assert.equal(b.indeksy, 10)
  const wszystko = await czesci(token(U.admin))
  assert.deepEqual(wszystko, { produkty: ['ER-300', 'HT-50-160', 'PT-2500'], czesci: 32, komplety: 48, indeksy: 28 })
})

test('bez drugiego składnika i bez profilu nikt nie widzi części, kompletów ani indeksów', async () => {
  for (const id of [U.klientPompa, U.producentB, U.admin]) {
    assert.deepEqual(await czesci(token(id, 'aal1')), BEZ_CZESCI)
  }
  assert.deepEqual(await czesci(token(U.bezProfilu)), BEZ_CZESCI)
  for (const sql of ['select * from public.parts', 'select * from public.part_kit_items', 'select * from public.service_items']) {
    await assert.rejects(jako(null, (tx) => tx.query(sql)), /permission denied/, sql)
  }
})

test('zalogowany użytkownik nie zmieni części, kompletów ani cen', async () => {
  const proby = [
    [U.producentD, `update public.parts set price_net = 1`],
    [U.klientPompa, `delete from public.part_kit_items`],
    [U.admin, `update public.service_items set price_net = 0`],
    [U.admin, `update public.products set sbom_version = 99`],
  ]
  for (const [id, sql] of proby) {
    await assert.rejects(jako(token(id), (tx) => tx.query(sql)), /permission denied/, sql)
  }
})

test('komplet: tylko dla części zamiennej, z elementem tego samego modelu i indeksem tego samego producenta', async () => {
  const id = async (sql) => (await db.query(sql)).rows[0].id
  const wirnik = await id(`select id from public.parts where key = 'imp'`)
  const rama = await id(`select id from public.parts where key = 'frame'`)
  const kolo = await id(`select id from public.parts where key = 'sw1'`)
  const uszczelnienie = await id(`select id from public.parts where key = 'mseal'`)
  const obcyIndeks = await id(`
    select s.id from public.service_items s join public.producers p on p.id = s.producer_id
    where p.name = 'Producent B' limit 1`)
  const swojIndeks = await id(`
    select s.id from public.service_items s join public.producers p on p.id = s.producer_id
    where p.name = 'Producent D' limit 1`)
  const wstaw = (part, service, kitPart) =>
    db.query(
      `insert into public.part_kit_items (part_id, service_item_id, kit_part_id, quantity, sort_order)
       values ($1, $2, $3, 1, 99)`,
      [part, service, kitPart],
    )
  await assert.rejects(wstaw(rama, null, kolo), /tylko do części zamiennej/)
  await assert.rejects(wstaw(wirnik, null, kolo), /tego samego produktu/)
  await assert.rejects(wstaw(wirnik, obcyIndeks, null), /producenta tego produktu/)
  await assert.rejects(wstaw(wirnik, swojIndeks, uszczelnienie), /part_kit_items_jedno_zrodlo/)
  await assert.rejects(
    db.query(`insert into public.parts (product_id, key, group_name, name, is_spare)
              select id, 'x', 'g', 'n', true from public.products limit 1`),
    /parts_czesc_zamienna_ma_indeks_i_cene/,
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
    ['client_product_access', 'part_kit_items', 'parts', 'producers', 'products', 'profiles', 'service_items'],
  )
  for (const r of rows) assert.ok(r.rls && r.wymaga_aal2, `tabela ${r.tabela}`)
})
