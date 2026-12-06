// Testy danych przykładowych „Rowery” (supabase/seed-rowery.sql) i tabeli instrukcji wymiany.
// Osobna baza testowa w pamięci: migracje, seed.sql, a potem seed-rowery.sql wykonany dwa razy.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'supabase')
const db = new PGlite()
const U = {
  klient: '00000000-0000-4000-8000-000000000101',
  producentE: '00000000-0000-4000-8000-000000000102',
  producentB: '00000000-0000-4000-8000-000000000103',
  bezRoli: '00000000-0000-4000-8000-000000000104',
}
const ROWERY = ['RD-200', 'RG-290', 'RS-280', 'RT-281']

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
  const rowery = readFileSync(join(root, 'seed-rowery.sql'), 'utf8')
  await db.exec(rowery)
  // Drugi raz: plik ma dać się wykonać ponownie bez błędu i bez nowych wierszy.
  await db.exec(rowery)
  await db.exec(`
    insert into auth.users (id, email) values
      ('${U.klient}', 'klient@partpark.example'), ('${U.producentE}', 'producent-e@partpark.example'),
      ('${U.producentB}', 'producent-b@partpark.example'), ('${U.bezRoli}', 'bez-roli@partpark.example');
    update public.profiles set role = 'klient' where user_id = '${U.klient}';
    update public.profiles set role = 'producent', producer_id = (select id from public.producers where name = 'Producent E')
      where user_id = '${U.producentE}';
    update public.profiles set role = 'producent', producer_id = (select id from public.producers where name = 'Producent B')
      where user_id = '${U.producentB}';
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
const widok = (claims) =>
  jako(claims, async (tx) => ({
    produkty: (await tx.query('select code from public.products order by code')).rows.map((r) => r.code),
    czesci: (await tx.query('select 1 from public.parts')).rows.length,
    instrukcje: (await tx.query('select 1 from public.part_instructions')).rows.length,
  }))

test('cztery rowery Producenta E są opublikowane, a dane pilotażu się nie zmieniły', async () => {
  const { rows } = await db.query(`
    select pr.code, pr.name, p.name as producent, pr.sbom_version is not null as opublikowany,
           count(pt.id)::int as elementy, (count(pt.id) filter (where pt.is_spare))::int as zamienne
    from public.products pr join public.producers p on p.id = pr.producer_id
    left join public.parts pt on pt.product_id = pr.id
    where p.name = 'Producent E' group by 1, 2, 3, 4 order by 1`)
  assert.deepEqual(rows, [
    { code: 'RD-200', name: 'Rower dziecięcy RD 200', producent: 'Producent E', opublikowany: true, elementy: 18, zamienne: 15 },
    { code: 'RG-290', name: 'Rower górski RG 290', producent: 'Producent E', opublikowany: true, elementy: 18, zamienne: 16 },
    { code: 'RS-280', name: 'Rower szosowy RS 280', producent: 'Producent E', opublikowany: true, elementy: 19, zamienne: 16 },
    { code: 'RT-281', name: 'Rower turystyczny RT 281', producent: 'Producent E', opublikowany: true, elementy: 22, zamienne: 19 },
  ])
  const reszta = await db.query(`
    select count(*)::int as elementy from public.parts pt join public.products pr on pr.id = pt.product_id
    where pr.code in ('PT-2500', 'ER-300', 'HT-50-160')`)
  assert.equal(reszta.rows[0].elementy, 32)
  const liczby = await db.query(`
    select (select count(*) from public.producers)::int as producenci, (select count(*) from public.products)::int as produkty,
           (select count(*) from public.service_items s join public.producers p on p.id = s.producer_id where p.name = 'Producent E')::int as indeksy`)
  assert.deepEqual(liczby.rows[0], { producenci: 4, produkty: 7, indeksy: 32 })
})

test('każda część zamienna roweru ma indeks, cenę, kształt i instrukcję; pozostałe elementy instrukcji nie mają', async () => {
  const { rows } = await db.query(`
    select (count(*) filter (where pt.is_spare))::int as zamienne,
           (count(*) filter (where pt.is_spare and pt.index_code is not null and pt.price_net > 0))::int as z_cena,
           (count(*) filter (where jsonb_array_length(pt.geometry) > 0))::int as z_ksztaltem,
           count(i.part_id)::int as instrukcje,
           (count(i.part_id) filter (where not pt.is_spare))::int as instrukcje_nie_zamiennych,
           count(distinct pt.index_code)::int as rozne_indeksy, count(*)::int as elementy
    from public.parts pt join public.products pr on pr.id = pt.product_id
    left join public.part_instructions i on i.part_id = pt.id
    where pr.code = any($1)`, [ROWERY])
  assert.deepEqual(rows[0], { zamienne: 66, z_cena: 66, z_ksztaltem: 77, instrukcje: 66, instrukcje_nie_zamiennych: 0, rozne_indeksy: 66, elementy: 77 })
  const tresc = await db.query(`
    select min(jsonb_array_length(steps))::int as najmniej_krokow, min(duration_min)::int as najkrocej,
           (count(*) filter (where cardinality(tools) = 0))::int as bez_narzedzi from public.part_instructions`)
  assert.deepEqual(tresc.rows[0], { najmniej_krokow: 3, najkrocej: 5, bez_narzedzi: 0 })
})

test('komplety rowerów: łańcuch górski ze spinką, smarem i kasetą; siodło bez kompletu', async () => {
  const kit = await db.query(`
    select coalesce(s.code, kp.key) as pozycja, k.required, coalesce(s.price_net, kp.price_net)::float8 as cena
    from public.part_kit_items k join public.parts pt on pt.id = k.part_id join public.products pr on pr.id = pt.product_id
    left join public.service_items s on s.id = k.service_item_id left join public.parts kp on kp.id = k.kit_part_id
    where pr.code = 'RG-290' and pt.key = 'chain' order by k.sort_order`)
  assert.deepEqual(kit.rows, [
    { pozycja: 'RE-SP12', required: true, cena: 19 },
    { pozycja: 'RE-SML', required: false, cena: 32 },
    { pozycja: 'cass', required: false, cena: 349 },
  ])
  const razem = await db.query(`
    select count(*)::int as pozycje, (count(*) filter (where k.kit_part_id is not null))::int as z_modelu
    from public.part_kit_items k join public.parts pt on pt.id = k.part_id join public.products pr on pr.id = pt.product_id
    where pr.code = any($1)`, [ROWERY])
  assert.deepEqual(razem.rows[0], { pozycje: 111, z_modelu: 8 })
  const siodlo = await db.query(`
    select count(k.id)::int as n from public.parts pt join public.products pr on pr.id = pt.product_id
    left join public.part_kit_items k on k.part_id = pt.id where pr.code = 'RS-280' and pt.key = 'saddle'`)
  assert.equal(siodlo.rows[0].n, 0)
})

test('instrukcję można dodać tylko do części zamiennej', async () => {
  await assert.rejects(
    db.query(`
      insert into public.part_instructions (part_id, title, duration_min, steps)
      select pt.id, 'x', 5, '["krok"]'::jsonb from public.parts pt join public.products pr on pr.id = pt.product_id
      where pr.code = 'RG-290' and pt.key = 'frame'`),
    /tylko do części zamiennej/,
  )
})

test('klient widzi rowery i ich instrukcje; Producent E tylko swoje; Producent B żadnego roweru', async () => {
  assert.deepEqual(await widok(token(U.klient)), { produkty: ['ER-300', 'HT-50-160', 'PT-2500', ...ROWERY], czesci: 109, instrukcje: 66 })
  assert.deepEqual(await widok(token(U.producentE)), { produkty: ROWERY, czesci: 77, instrukcje: 66 })
  assert.deepEqual(await widok(token(U.producentB)), { produkty: ['PT-2500'], czesci: 10, instrukcje: 0 })
  const indeksyB = await jako(token(U.producentB), async (tx) => (await tx.query(`select 1 from public.service_items where code like 'RE-%'`)).rows.length)
  assert.equal(indeksyB, 0)
})

test('bez drugiego składnika, bez roli i bez logowania instrukcji nie widać; nikt ich nie zmieni', async () => {
  for (const claims of [token(U.klient, 'aal1'), token(U.producentE, 'aal1'), token(U.bezRoli)]) {
    assert.deepEqual(await widok(claims), { produkty: [], czesci: 0, instrukcje: 0 })
  }
  await assert.rejects(jako(null, (tx) => tx.query('select * from public.part_instructions')), /permission denied/)
  for (const sql of [`update public.part_instructions set title = 'x'`, 'delete from public.part_instructions']) {
    await assert.rejects(jako(token(U.producentE), (tx) => tx.query(sql)), /permission denied/, sql)
  }
})

test('instrukcja nieopublikowanego produktu jest niewidoczna dla klienta', async () => {
  await db.exec(`update public.products set sbom_version = null, sbom_published_on = null where code = 'RD-200'`)
  try {
    const klient = await widok(token(U.klient))
    assert.ok(!klient.produkty.includes('RD-200'))
    assert.equal(klient.instrukcje, 51)
    assert.equal((await widok(token(U.producentE))).instrukcje, 66)
  } finally {
    await db.exec(`update public.products set sbom_version = 1, sbom_published_on = '2026-11-28' where code = 'RD-200'`)
  }
})
