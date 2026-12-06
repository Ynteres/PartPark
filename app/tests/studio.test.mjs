// Testy sBoM Studio w bazie: wersja robocza, publikacja i dopisywanie indeksów serwisowych.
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
  klient: '00000000-0000-4000-8000-000000000201',
  producentB: '00000000-0000-4000-8000-000000000202',
  producentD: '00000000-0000-4000-8000-000000000203',
  admin: '00000000-0000-4000-8000-000000000204',
  bezRoli: '00000000-0000-4000-8000-000000000205',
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
  const one = async (sql) => (await db.query(sql)).rows[0].id
  ID.pompa = await one(`select id from public.products where code = 'HT-50-160'`)
  ID.wozek = await one(`select id from public.products where code = 'PT-2500'`)
  ID.rama = await one(`select id from public.parts where product_id = '${ID.pompa}' and key = 'base'`)
  ID.wirnik = await one(`select id from public.parts where product_id = '${ID.pompa}' and key = 'imp'`)
  ID.uszczelnienie = await one(`select id from public.parts where product_id = '${ID.pompa}' and key = 'mseal'`)
  ID.producentB = await one(`select id from public.producers where name = 'Producent B'`)
  ID.producentD = await one(`select id from public.producers where name = 'Producent D'`)
  ID.indeksD = await one(`select id from public.service_items where producer_id = '${ID.producentD}' order by code limit 1`)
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
const szkic = (tx, produkt, zmiany) =>
  tx.query(
    `insert into public.sbom_drafts (product_id, changes) values ($1, $2::jsonb)
     on conflict (product_id) do update set changes = excluded.changes returning updated_by`,
    [produkt, JSON.stringify(zmiany)],
  )
const publikuj = (tx, produkt) => tx.query(`select public.publish_sbom($1) as wersja`, [produkt])
const POZOSTALI = () => [token(U.klient), token(U.admin), token(U.bezRoli), token(U.producentD, 'aal1'), { sub: U.producentD, role: 'authenticated' }]

test('producent zapisuje, zmienia i usuwa wersję roboczą swojego produktu', async () => {
  const wynik = await jako(token(U.producentD), async (tx) => {
    const a = await szkic(tx, ID.pompa, { [ID.wirnik]: { price_net: 700 } })
    const b = await szkic(tx, ID.pompa, { [ID.wirnik]: { price_net: 710 } })
    const widzi = (await tx.query(`select changes -> $1 ->> 'price_net' as cena from public.sbom_drafts`, [ID.wirnik])).rows
    const usuniete = (await tx.query(`delete from public.sbom_drafts where product_id = $1 returning 1`, [ID.pompa])).rows.length
    return { autor: [a.rows[0].updated_by, b.rows[0].updated_by], widzi, usuniete }
  })
  assert.deepEqual(wynik, { autor: [U.producentD, U.producentD], widzi: [{ cena: '710' }], usuniete: 1 })
})

test('wersji roboczej cudzego produktu producent nie zobaczy, nie założy, nie zmieni i nie usunie', async () => {
  await db.query(`insert into public.sbom_drafts (product_id, changes) values ($1, '{}')`, [ID.pompa])
  try {
    const b = await jako(token(U.producentB), async (tx) => ({
      widzi: (await tx.query('select 1 from public.sbom_drafts')).rows.length,
      zmienione: (await tx.query(`update public.sbom_drafts set changes = '{"x":{}}' returning 1`)).rows.length,
      usuniete: (await tx.query(`delete from public.sbom_drafts returning 1`)).rows.length,
    }))
    assert.deepEqual(b, { widzi: 0, zmienione: 0, usuniete: 0 })
    await assert.rejects(jako(token(U.producentB), (tx) => szkic(tx, ID.pompa, {})), /row-level security/)
    // Klient, administrator, konto bez roli i sesja bez kodu: nic nie widzą i niczego nie założą.
    for (const claims of POZOSTALI()) {
      assert.equal(await jako(claims, async (tx) => (await tx.query('select 1 from public.sbom_drafts')).rows.length), 0, claims.sub)
      await assert.rejects(jako(claims, (tx) => tx.query(`insert into public.sbom_drafts (product_id) values ($1)`, [ID.wozek])), /row-level security/)
    }
    await assert.rejects(jako(null, (tx) => tx.query('select 1 from public.sbom_drafts')), /permission denied/)
  } finally {
    await db.query(`delete from public.sbom_drafts`)
  }
})

test('publikacja przenosi zmiany do katalogu, podnosi wersję i usuwa wersję roboczą', async () => {
  const wynik = await jako(token(U.producentD), async (tx) => {
    await szkic(tx, ID.pompa, {
      [ID.rama]: { name: 'Rama fundamentowa stalowa', is_spare: true, index_code: ' HT-50-99 ', price_net: 250 },
      [ID.wirnik]: {
        price_net: 700,
        kit: [
          { service_item_id: ID.indeksD, kit_part_id: null, quantity: 2, required: false },
          { service_item_id: null, kit_part_id: ID.rama, quantity: 1, required: true },
        ],
      },
    })
    const przed = (await tx.query(`select name, is_spare from public.parts where id = $1`, [ID.rama])).rows[0]
    const wersja = (await publikuj(tx, ID.pompa)).rows[0].wersja
    await przelacz(tx, token(U.klient))
    const rama = (await tx.query(`select name, is_spare, index_code, price_net::float8 as cena from public.parts where id = $1`, [ID.rama])).rows[0]
    const wirnik = (await tx.query(`select price_net::float8 as cena from public.parts where id = $1`, [ID.wirnik])).rows[0].cena
    const komplet = (await tx.query(
      `select service_item_id, kit_part_id, quantity::float8 as ilosc, required from public.part_kit_items where part_id = $1 order by sort_order`,
      [ID.wirnik],
    )).rows
    const produkt = (await tx.query(`select sbom_version, sbom_published_on = current_date as dzisiaj from public.products where id = $1`, [ID.pompa])).rows[0]
    await przelacz(tx, token(U.producentD))
    const szkice = (await tx.query('select 1 from public.sbom_drafts')).rows.length
    return { przed, wersja, rama, wirnik, komplet, produkt, szkice }
  })
  assert.deepEqual(wynik, {
    przed: { name: 'Rama fundamentowa', is_spare: false },
    wersja: 5,
    rama: { name: 'Rama fundamentowa stalowa', is_spare: true, index_code: 'HT-50-99', cena: 250 },
    wirnik: 700,
    komplet: [
      { service_item_id: ID.indeksD, kit_part_id: null, ilosc: 2, required: false },
      { service_item_id: null, kit_part_id: ID.rama, ilosc: 1, required: true },
    ],
    produkt: { sbom_version: 5, dzisiaj: true },
    szkice: 0,
  })
  // Próba była wycofana: w bazie zostaje wersja 4.
  assert.equal((await db.query(`select sbom_version from public.products where id = $1`, [ID.pompa])).rows[0].sbom_version, 4)
})

test('część zamienna bez indeksu albo bez ceny blokuje publikację', async () => {
  for (const zmiana of [{ is_spare: true }, { is_spare: true, index_code: 'HT-50-99' }, { is_spare: true, price_net: 10 }]) {
    await assert.rejects(
      jako(token(U.producentD), async (tx) => {
        await szkic(tx, ID.pompa, { [ID.rama]: zmiana })
        return publikuj(tx, ID.pompa)
      }),
      /parts_czesc_zamienna_ma_indeks_i_cene/,
      JSON.stringify(zmiana),
    )
  }
  await assert.rejects(
    jako(token(U.producentD), async (tx) => {
      await szkic(tx, ID.pompa, { [ID.wirnik]: { price_net: null } })
      return publikuj(tx, ID.pompa)
    }),
    /parts_czesc_zamienna_ma_indeks_i_cene/,
  )
})

test('wyłączenie części z zamiennych usuwa jej komplet i wpisy w cudzych kompletach', async () => {
  const wynik = await jako(token(U.producentD), async (tx) => {
    const ile = async () => ({
      wlasny: (await tx.query(`select 1 from public.part_kit_items where part_id = $1`, [ID.uszczelnienie])).rows.length,
      wCudzych: (await tx.query(`select 1 from public.part_kit_items where kit_part_id = $1`, [ID.uszczelnienie])).rows.length,
      wirnika: (await tx.query(`select 1 from public.part_kit_items where part_id = $1`, [ID.wirnik])).rows.length,
    })
    const przed = await ile()
    await szkic(tx, ID.pompa, { [ID.uszczelnienie]: { is_spare: false } })
    await publikuj(tx, ID.pompa)
    return { przed, po: await ile() }
  })
  assert.ok(wynik.przed.wlasny > 0 && wynik.przed.wCudzych > 0)
  assert.deepEqual(wynik.po, { wlasny: 0, wCudzych: 0, wirnika: wynik.przed.wirnika - 1 })
})

test('publikuje tylko producent, tylko swój produkt, tylko z drugim składnikiem i tylko gdy są zmiany', async () => {
  await assert.rejects(jako(token(U.producentD), (tx) => publikuj(tx, ID.pompa)), /Nie ma zmian do opublikowania/)
  await db.query(`insert into public.sbom_drafts (product_id, changes) values ($1, $2::jsonb)`, [ID.pompa, JSON.stringify({ [ID.wirnik]: { price_net: 1 } })])
  try {
    for (const claims of [token(U.producentB), token(U.klient), token(U.admin), token(U.bezRoli)]) {
      await assert.rejects(jako(claims, (tx) => publikuj(tx, ID.pompa)), /nie może opublikować/, claims.sub)
    }
    await assert.rejects(jako(token(U.producentD, 'aal1'), (tx) => publikuj(tx, ID.pompa)), /drugim składnikiem/)
    await assert.rejects(jako(null, (tx) => publikuj(tx, ID.pompa)), /permission denied/)
    await assert.rejects(
      jako(token(U.producentD), async (tx) => {
        await szkic(tx, ID.pompa, { [(await tx.query(`select id from public.parts where product_id = $1 limit 1`, [ID.wozek])).rows[0]?.id ?? ID.wozek]: { price_net: 1 } })
        return publikuj(tx, ID.pompa)
      }),
      /spoza tego produktu/,
    )
    assert.equal((await db.query(`select price_net::float8 as cena from public.parts where id = $1`, [ID.wirnik])).rows[0].cena, 690)
  } finally {
    await db.query(`delete from public.sbom_drafts`)
  }
})

test('pierwsza publikacja szkicu nadaje wersję 1', async () => {
  await db.exec(`
    insert into public.products (producer_id, code, name) values ('${ID.producentD}', 'HT-SZKIC', 'Model w szkicu');
    insert into public.parts (product_id, key, group_name, name) select id, 'x', 'Grupa', 'Element' from public.products where code = 'HT-SZKIC';`)
  try {
    const szkicId = (await db.query(`select id from public.products where code = 'HT-SZKIC'`)).rows[0].id
    const wersja = await jako(token(U.producentD), async (tx) => (await publikuj(tx, szkicId)).rows[0].wersja)
    assert.equal(wersja, 1)
  } finally {
    await db.exec(`delete from public.products where code = 'HT-SZKIC'`)
  }
})

test('producent dopisuje indeks serwisowy tylko swojemu producentowi i nie zmieni istniejących', async () => {
  const dodaj = (claims, producent) =>
    jako(claims, async (tx) =>
      (await tx.query(`insert into public.service_items (producer_id, code, name, price_net) values ($1, 'SRV-NOWY', 'Nowy indeks', 12.5) returning code`, [producent])).rows.length,
    )
  assert.equal(await dodaj(token(U.producentB), ID.producentB), 1)
  await assert.rejects(dodaj(token(U.producentB), ID.producentD), /row-level security/)
  for (const claims of [token(U.klient), token(U.admin), token(U.bezRoli), token(U.producentB, 'aal1')]) {
    await assert.rejects(dodaj(claims, ID.producentB), /row-level security/, claims.sub)
  }
  for (const sql of [`update public.service_items set price_net = 1`, `delete from public.service_items`]) {
    await assert.rejects(jako(token(U.producentB), (tx) => tx.query(sql)), /permission denied/, sql)
  }
})

test('producent nie zapisze wprost do części, kompletów ani produktów: zostaje publikacja', async () => {
  for (const sql of [
    `update public.parts set price_net = 1`,
    `update public.parts set is_spare = false`,
    `delete from public.part_kit_items`,
    `insert into public.part_kit_items (part_id, service_item_id, quantity) values ('${ID.wirnik}', '${ID.indeksD}', 1)`,
    `update public.products set sbom_version = 99`,
    `insert into public.products (producer_id, code, name) values ('${ID.producentD}', 'X', 'x')`,
  ]) {
    await assert.rejects(jako(token(U.producentD), (tx) => tx.query(sql)), /permission denied/, sql)
  }
})
