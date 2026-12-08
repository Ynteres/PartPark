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
  bezRoli: '00000000-0000-4000-8000-000000000006',
  admin2: '00000000-0000-4000-8000-000000000007',
}
const NOWE = '00000000-0000-4000-8000-000000000099'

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
      ('${U.bezRoli}', 'bez-roli@partpark.example'),
      ('${U.admin2}', 'administrator-2@partpark.example');
    -- Profile założył wyzwalacz na auth.users. Role nadaje tu właściciel bazy, tak jak w panelu Supabase.
    update public.profiles set is_client = true where user_id in ('${U.klientPompa}', '${U.klientWozek}');
    update public.profiles set producer_id = (select id from public.producers where name = 'Producent B')
      where user_id = '${U.producentB}';
    update public.profiles set producer_id = (select id from public.producers where name = 'Producent D')
      where user_id = '${U.producentD}';
    update public.profiles set is_administrator = true where user_id in ('${U.admin}', '${U.admin2}');
    -- Wpisy z czasu, gdy klient widział tylko wskazane produkty. Żadna reguła już z nich nie korzysta.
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
// Zmienia konto w trakcie tej samej transakcji, żeby sprawdzić skutek zmiany oczami innego konta.
const przelacz = (tx, claims) => tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
const WSZYSTKIE = ['ER-300', 'HT-50-160', 'PT-2500']
const producent = (nazwa) => `(select id from public.producers where name = '${nazwa}')`
// Próba zmiany ról jako dane konto: rola klienta (tak albo nie) i producent (albo brak). Zwraca liczbę zmienionych wierszy.
const zmienRole = (claims, cel, klient, prod = 'null') =>
  jako(claims, async (tx) =>
    (
      await tx.query(
        `update public.profiles set is_client = ${klient ? 'true' : 'false'}, producer_id = ${prod}
         where user_id = '${cel}' returning user_id`,
      )
    ).rows.length,
  )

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

test('klient widzi wszystkie opublikowane produkty, ich producentów i tylko swój profil', async () => {
  assert.deepEqual(await widok(token(U.klientPompa)), {
    produkty: WSZYSTKIE,
    producenci: ['Producent B', 'Producent C', 'Producent D'],
    profile: 1,
    dostep: 1,
  })
  assert.deepEqual((await widok(token(U.klientWozek))).produkty, WSZYSTKIE)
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
    produkty: WSZYSTKIE,
    producenci: ['Producent B', 'Producent C', 'Producent D'],
    profile: 7,
    dostep: 2,
  })
})

test('bez drugiego składnika (aal1) nikt nie widzi żadnego wiersza', async () => {
  for (const id of [U.klientPompa, U.producentB, U.admin]) {
    assert.deepEqual(await widok(token(id, 'aal1')), NIC)
  }
  assert.deepEqual(await widok({ sub: U.admin, role: 'authenticated' }), NIC)
})

test('konto bez roli widzi tylko własny profil', async () => {
  assert.deepEqual(await widok(token(U.bezRoli)), { ...NIC, profile: 1 })
})

test('niezalogowany (anon) nie ma dostępu do tabel ani do funkcji pomocniczych', async () => {
  for (const sql of [
    'select * from public.products',
    'select * from public.producers',
    'select * from public.profiles',
    'select * from public.client_product_access',
    'select private.is_admin()',
    'select private.is_client()',
    `update public.profiles set is_client = true`,
  ]) {
    await assert.rejects(jako(null, (tx) => tx.query(sql)), /permission denied/, sql)
  }
})

test('poza rolą klienta i producentem w profilu zalogowany użytkownik niczego nie zapisze, także administrator', async () => {
  const proby = [
    [U.klientPompa, `update public.profiles set email = 'x' where user_id = '${U.klientPompa}'`],
    [U.admin, `update public.profiles set email = 'x' where user_id = '${U.bezRoli}'`],
    [U.admin, `update public.profiles set user_id = '${NOWE}' where user_id = '${U.bezRoli}'`],
    [U.admin, `update public.profiles set role_changed_by = null`],
    [U.admin, `delete from public.profiles where user_id = '${U.bezRoli}'`],
    [
      U.klientPompa,
      `insert into public.client_product_access (client_id, product_id)
         select '${U.klientPompa}', id from public.products`,
    ],
    [U.producentB, `update public.products set name = 'x'`],
    [U.admin, `insert into public.producers (name) values ('Producent X')`],
    [U.admin, `delete from public.client_product_access`],
    [U.admin, `insert into public.profiles (user_id, is_client) values ('${NOWE}', true)`],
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

test('konto może mieć kilka ról naraz, a uprawnienia się sumują', async () => {
  const b = producent('Producent B')
  const pompa = `(select id from public.products where code = 'HT-50-160')`
  const wozek = `(select id from public.products where code = 'PT-2500')`
  // Klient i producent B w jednym koncie: katalog jak klient, wersje robocze tylko własnego producenta.
  const klientProducent = await jako(token(U.admin), async (tx) => {
    await tx.query(`update public.profiles set is_client = true, producer_id = ${b} where user_id = '${U.bezRoli}'`)
    await przelacz(tx, token(U.bezRoli))
    const produkty = (await tx.query('select code from public.products order by code')).rows.map((r) => r.code)
    const swoja = (await tx.query(`insert into public.sbom_drafts (product_id, changes) values (${wozek}, '{}') returning product_id`)).rows.length
    await tx.query('savepoint obca')
    const obca = await tx.query(`insert into public.sbom_drafts (product_id, changes) values (${pompa}, '{}')`).then(
      () => 'przeszło',
      (e) => e.message,
    )
    await tx.query('rollback to savepoint obca')
    const cenniki = (await tx.query('select private.user_producer_id() is not null as producent, private.is_client() as klient, private.is_admin() as administrator')).rows[0]
    return { produkty, swoja, obca, cenniki }
  })
  assert.deepEqual(klientProducent.produkty, WSZYSTKIE)
  assert.equal(klientProducent.swoja, 1)
  assert.match(klientProducent.obca, /row-level security/)
  assert.deepEqual(klientProducent.cenniki, { producent: true, klient: true, administrator: false })

  // Administrator dopisuje sobie rolę klienta i producenta. Zostaje administratorem.
  const adminZRolami = await jako(token(U.admin), async (tx) => {
    const zmiana = await tx.query(
      `update public.profiles set is_client = true, producer_id = ${b} where user_id = '${U.admin}'
       returning is_administrator, is_client, producer_id is not null as producent`,
    )
    const profile = (await tx.query('select count(*)::int as n from public.profiles')).rows[0].n
    const szkic = (await tx.query(`insert into public.sbom_drafts (product_id, changes) values (${wozek}, '{}') returning product_id`)).rows.length
    return { wiersz: zmiana.rows[0], profile, szkic }
  })
  assert.deepEqual(adminZRolami.wiersz, { is_administrator: true, is_client: true, producent: true })
  assert.equal(adminZRolami.profile, 7)
  assert.equal(adminZRolami.szkic, 1)

  // Sama rola administratora nie daje dostępu do sBoM Studio.
  await assert.rejects(
    jako(token(U.admin), (tx) => tx.query(`insert into public.sbom_drafts (product_id, changes) values (${wozek}, '{}')`)),
    /row-level security/,
  )
})

test('każde nowe konto dostaje profil bez roli, a zmiana e-maila trafia do profilu', async () => {
  const profil = async () =>
    (await db.query(`select email, is_administrator, is_client, producer_id from public.profiles where user_id = $1`, [NOWE])).rows
  try {
    await db.query(`insert into auth.users (id, email) values ($1, 'nowe@partpark.example')`, [NOWE])
    assert.deepEqual(await profil(), [{ email: 'nowe@partpark.example', is_administrator: false, is_client: false, producer_id: null }])
    assert.deepEqual(await widok(token(NOWE)), { ...NIC, profile: 1 })
    await db.query(`update auth.users set email = 'zmienione@partpark.example' where id = $1`, [NOWE])
    assert.equal((await profil())[0].email, 'zmienione@partpark.example')
  } finally {
    await db.query(`delete from auth.users where id = $1`, [NOWE])
  }
  assert.deepEqual(await profil(), [])
})

test('administrator nadaje i zdejmuje role klienta i producenta, a zmiana działa od razu', async () => {
  // Konto bez roli zostaje klientem i widzi katalog.
  const jakoKlient = await jako(token(U.admin), async (tx) => {
    const zmiana = await tx.query(
      `update public.profiles set is_client = true, producer_id = null where user_id = '${U.bezRoli}'
       returning is_client, role_changed_by, role_changed_at is not null as ma_date`,
    )
    assert.deepEqual(zmiana.rows, [{ is_client: true, role_changed_by: U.admin, ma_date: true }])
    await przelacz(tx, token(U.bezRoli))
    return (await tx.query('select code from public.products order by code')).rows.map((r) => r.code)
  })
  assert.deepEqual(jakoKlient, WSZYSTKIE)

  // Konto bez roli zostaje producentem B i widzi tylko jego produkt.
  const jakoProducent = await jako(token(U.admin), async (tx) => {
    await tx.query(
      `update public.profiles set producer_id = ${producent('Producent B')}
       where user_id = '${U.bezRoli}'`,
    )
    await przelacz(tx, token(U.bezRoli))
    return (await tx.query('select code from public.products order by code')).rows.map((r) => r.code)
  })
  assert.deepEqual(jakoProducent, ['PT-2500'])

  // Producent przepisany do innego producenta traci stare dane i dostaje nowe.
  const przepisany = await jako(token(U.admin), async (tx) => {
    await tx.query(
      `update public.profiles set producer_id = ${producent('Producent D')} where user_id = '${U.producentB}'`,
    )
    await przelacz(tx, token(U.producentB))
    return (await tx.query('select code from public.products order by code')).rows.map((r) => r.code)
  })
  assert.deepEqual(przepisany, ['HT-50-160'])

  // Zdjęcie roli odbiera dostęp do danych.
  const bezRoli = await jako(token(U.admin), async (tx) => {
    await tx.query(`update public.profiles set is_client = false, producer_id = null where user_id = '${U.klientPompa}'`)
    await przelacz(tx, token(U.klientPompa))
    return (await tx.query('select code from public.products')).rows.length
  })
  assert.equal(bezRoli, 0)

  // Każda próba była wycofana, więc stan kont jest taki jak na początku.
  assert.deepEqual((await widok(token(U.bezRoli))).produkty, [])
  assert.deepEqual((await widok(token(U.producentB))).produkty, ['PT-2500'])
})

test('roli administratora nie da się nadać ani zdjąć w aplikacji', async () => {
  // Aplikacja nie ma prawa zapisu do kolumny z rolą administratora: odmowa zapada przed regułami dostępu.
  const proby = [
    [U.admin, `update public.profiles set is_administrator = true where user_id = '${U.bezRoli}'`],
    [U.admin, `update public.profiles set is_administrator = false where user_id = '${U.admin2}'`],
    [U.admin, `update public.profiles set is_administrator = false where user_id = '${U.admin}'`],
    [U.admin, `update public.profiles set is_administrator = true, is_client = true where user_id = '${U.klientPompa}'`],
    [U.klientPompa, `update public.profiles set is_administrator = true where user_id = '${U.klientPompa}'`],
    [U.producentB, `update public.profiles set is_administrator = true where user_id = '${U.producentB}'`],
    [U.bezRoli, `update public.profiles set is_administrator = true where user_id = '${U.bezRoli}'`],
  ]
  for (const [id, sql] of proby) {
    await assert.rejects(jako(token(id), (tx) => tx.query(sql)), /permission denied/, sql)
  }
  // Zmiana pozostałych ról na koncie administratora nie rusza roli administratora.
  const poZmianie = await jako(token(U.admin), async (tx) => {
    await tx.query(`update public.profiles set is_client = true where user_id = '${U.admin2}'`)
    await tx.query(`update public.profiles set is_client = false, producer_id = null where user_id = '${U.admin2}'`)
    return (await tx.query(`select is_administrator from public.profiles where user_id = '${U.admin2}'`)).rows[0].is_administrator
  })
  assert.equal(poZmianie, true)
})

test('ról nie zmieni nikt poza administratorem z drugim składnikiem', async () => {
  const d = producent('Producent D')
  const proby = [
    // Klient nie zrobi z siebie producenta, nie zdejmie sobie roli i nie zmieni cudzego konta.
    [token(U.klientPompa), U.klientPompa, true, d],
    [token(U.klientPompa), U.klientPompa, false, 'null'],
    [token(U.klientPompa), U.klientWozek, false, 'null'],
    // Producent B nie przepisze się do producenta D, nie dopisze sobie roli klienta i nie zmieni konta producenta D.
    [token(U.producentB), U.producentB, false, d],
    [token(U.producentB), U.producentB, true, producent('Producent B')],
    [token(U.producentB), U.producentD, true, 'null'],
    // Konto bez roli nie nada sobie roli.
    [token(U.bezRoli), U.bezRoli, true, 'null'],
    // Administrator bez drugiego składnika niczego nie zmieni.
    [token(U.admin, 'aal1'), U.bezRoli, true, 'null'],
    [{ sub: U.admin, role: 'authenticated' }, U.bezRoli, true, 'null'],
  ]
  for (const [claims, cel, klient, prod] of proby) {
    assert.equal(await zmienRole(claims, cel, klient, prod), 0, JSON.stringify([claims.sub, cel, klient]))
  }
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

test('klient widzi części i komplety wszystkich opublikowanych produktów, a indeksy tylko z kompletów', async () => {
  const klient = await czesci(token(U.klientPompa))
  // Indeksy serwisowe: tylko te, które są w kompletach, a nie cały cennik producenta.
  const wKompletach = (
    await db.query(`select count(distinct service_item_id)::int as n from public.part_kit_items`)
  ).rows[0].n
  assert.deepEqual(klient, { produkty: WSZYSTKIE, czesci: 32, komplety: 48, indeksy: wKompletach })
  assert.deepEqual(await czesci(token(U.klientWozek)), klient)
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
    assert.deepEqual(klient.produkty, WSZYSTKIE)
    assert.equal(klient.czesci, 32)
    assert.deepEqual((await widok(token(U.klientPompa))).produkty, WSZYSTKIE)
    // Właściciel widzi wersję roboczą, inny producent nie.
    assert.deepEqual((await widok(token(U.producentD))).produkty, ['HT-50-160', 'HT-ROBOCZY'])
    assert.equal((await czesci(token(U.producentD))).czesci, 11)
    assert.deepEqual((await widok(token(U.producentB))).produkty, ['PT-2500'])
  } finally {
    await db.exec(`delete from public.products where code = 'HT-ROBOCZY'`)
  }
})

test('producent widzi części i indeksy swojego producenta, administrator wszystkie', async () => {
  const b = await czesci(token(U.producentB))
  assert.deepEqual(b.produkty, ['PT-2500'])
  assert.equal(b.indeksy, 10)
  const wszystko = await czesci(token(U.admin))
  assert.deepEqual(wszystko, { produkty: WSZYSTKIE, czesci: 32, komplety: 48, indeksy: 28 })
})

test('producent nie zobaczy danych innego producenta, także gdy zna ich identyfikatory', async () => {
  // Identyfikatory zebrane przez właściciela bazy: po jednym wierszu każdego producenta z każdej tabeli.
  const cudze = async (nazwa) =>
    (
      await db.query(
        `select pr.id as producent, p.id as produkt, c.id as czesc, k.id as komplet, s.id as indeks, f.user_id as konto
         from public.producers pr
         join public.products p on p.producer_id = pr.id
         join lateral (select id from public.parts where product_id = p.id and is_spare limit 1) c on true
         join lateral (
           select k.id from public.part_kit_items k join public.parts kp on kp.id = k.part_id
           where kp.product_id = p.id limit 1) k on true
         join lateral (select id from public.service_items where producer_id = pr.id limit 1) s on true
         left join public.profiles f on f.producer_id = pr.id
         where pr.name = $1`,
        [nazwa],
      )
    ).rows[0]
  const pytania = (x) => [
    ['producers', `select 1 from public.producers where id = '${x.producent}'`],
    ['products', `select 1 from public.products where id = '${x.produkt}'`],
    ['products po producencie', `select 1 from public.products where producer_id = '${x.producent}'`],
    ['parts', `select 1 from public.parts where id = '${x.czesc}'`],
    ['parts po produkcie', `select 1 from public.parts where product_id = '${x.produkt}'`],
    ['part_kit_items', `select 1 from public.part_kit_items where id = '${x.komplet}'`],
    ['service_items', `select 1 from public.service_items where id = '${x.indeks}'`],
    ['service_items po producencie', `select 1 from public.service_items where producer_id = '${x.producent}'`],
    ['profiles po producencie', `select 1 from public.profiles where producer_id = '${x.producent}'`],
  ]
  const liczby = (claims, x) =>
    jako(claims, async (tx) => {
      const wynik = {}
      for (const [nazwa, sql] of pytania(x)) wynik[nazwa] = (await tx.query(sql)).rows.length
      return wynik
    })
  const b = await cudze('Producent B')
  const c = await cudze('Producent C')
  const d = await cudze('Producent D')
  const zero = Object.fromEntries(pytania(b).map(([nazwa]) => [nazwa, 0]))

  // Producent B: nic od C i D. Producent D: nic od B i C.
  assert.deepEqual(await liczby(token(U.producentB), c), zero)
  assert.deepEqual(await liczby(token(U.producentB), d), zero)
  assert.deepEqual(await liczby(token(U.producentD), b), zero)
  assert.deepEqual(await liczby(token(U.producentD), c), zero)
  // Te same pytania o własne dane zwracają wiersze, więc zera wyżej nie biorą się z błędu w pytaniach.
  for (const n of Object.values(await liczby(token(U.producentB), b))) assert.ok(n > 0)

  // Pełny obraz producenta B: wszystko, co widzi, należy do producenta B.
  const obraz = await jako(token(U.producentB), async (tx) => ({
    producenci: (await tx.query('select name from public.producers')).rows.map((r) => r.name),
    wlascicieleProduktow: (await tx.query('select distinct producer_id from public.products')).rows.map((r) => r.producer_id),
    wlascicieleIndeksow: (await tx.query('select distinct producer_id from public.service_items')).rows.map((r) => r.producer_id),
    produktyCzesci: (await tx.query('select distinct product_id from public.parts')).rows.map((r) => r.product_id),
    konta: (await tx.query('select user_id, email from public.profiles')).rows,
  }))
  assert.deepEqual(obraz, {
    producenci: ['Producent B'],
    wlascicieleProduktow: [b.producent],
    wlascicieleIndeksow: [b.producent],
    produktyCzesci: [b.produkt],
    konta: [{ user_id: U.producentB, email: 'producent-b@partpark.example' }],
  })
})

test('bez drugiego składnika i bez roli nikt nie widzi części, kompletów ani indeksów', async () => {
  for (const id of [U.klientPompa, U.producentB, U.admin]) {
    assert.deepEqual(await czesci(token(id, 'aal1')), BEZ_CZESCI)
  }
  assert.deepEqual(await czesci(token(U.bezRoli)), BEZ_CZESCI)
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
    ['client_product_access', 'part_instructions', 'part_kit_items', 'parts', 'price_changes', 'price_lists', 'producers', 'products', 'profiles', 'rfq_sends', 'sbom_drafts', 'service_items'],
  )
  for (const r of rows) assert.ok(r.rls && r.wymaga_aal2, `tabela ${r.tabela}`)
})

test('prawa zapisu w aplikacji: rola w profilu, adres BOK producenta, wersja robocza sBoM i dopisanie indeksu serwisowego', async () => {
  const tabele = await db.query(`
    select c.relname as tabela from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and has_table_privilege('authenticated', c.oid, 'insert, update, delete')
    order by 1`)
  assert.deepEqual(tabele.rows.map((r) => r.tabela), ['sbom_drafts'])
  const kolumny = async (prawo) =>
    (
      await db.query(
        `select c.relname || '.' || a.attname as kolumna from pg_attribute a
         join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'sbom_drafts' and a.attnum > 0 and not a.attisdropped
           and has_column_privilege('authenticated', c.oid, a.attnum, $1) order by 1`,
        [prawo],
      )
    ).rows.map((r) => r.kolumna)
  // Adres BOK zmienia producent na ekranie „Poczta” (reguła: tylko własny producent, tests/wysylka.test.mjs).
  assert.deepEqual(await kolumny('update'), ['producers.bok_email', 'profiles.is_client', 'profiles.producer_id'])
  assert.deepEqual(await kolumny('insert'), ['service_items.code', 'service_items.name', 'service_items.price_net', 'service_items.producer_id'])
  const anon = await db.query(`
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and has_table_privilege('anon', c.oid, 'select, insert, update, delete')`)
  assert.equal(anon.rows.length, 0)
})
