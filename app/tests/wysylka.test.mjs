// Testy w bazie: wysyłka zapytania e-mailem (rezerwacja numerów, limit, przejęcie numeru przez funkcję wysyłki),
// adres BOK zmieniany przez producenta (ekran „Poczta”) i fikcyjne dane domyślne konta z rolą Klient.
// Osobna baza testowa w pamięci: migracje i seed.sql. Każda próba jest wycofywana.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'supabase')
const U = {
  klient: '00000000-0000-4000-8000-000000000501',
  klient2: '00000000-0000-4000-8000-000000000502',
  producentD: '00000000-0000-4000-8000-000000000503',
  admin: '00000000-0000-4000-8000-000000000504',
  nowy: '00000000-0000-4000-8000-000000000505',
}
const FIRMA = ['Serwis testowy', 'Kierownik utrzymania ruchu', '0000000000', '000 000 000', 'serwis@firma.example', 'Hala 1, zakład testowy']
const DANE = 'company_name, contact_person, tax_id, phone, contact_email, delivery_address'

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
const db = new PGlite()
const P = {}

before(async () => {
  await db.exec(PRZYGOTOWANIE)
  for (const file of readdirSync(join(root, 'migrations')).sort()) await db.exec(readFileSync(join(root, 'migrations', file), 'utf8'))
  await db.exec(readFileSync(join(root, 'seed.sql'), 'utf8'))
  await db.exec(`
    insert into auth.users (id, email) values
      ('${U.klient}', 'klient@partpark.example'), ('${U.klient2}', 'klient-2@partpark.example'),
      ('${U.producentD}', 'producent-d@partpark.example'), ('${U.admin}', 'administrator@partpark.example'),
      ('${U.nowy}', 'nowy@partpark.example');
    -- Klient 2 ma własne dane firmy, zanim dostanie rolę: wyzwalacz ich nie nadpisze.
    update public.profiles set company_name = 'Firma klienta 2', delivery_address = 'Magazyn 2' where user_id = '${U.klient2}';
    update public.profiles set is_client = true where user_id in ('${U.klient}', '${U.klient2}');
    update public.profiles set is_administrator = true where user_id = '${U.admin}';
    update public.profiles set producer_id = (select id from public.producers where name = 'Producent D') where user_id = '${U.producentD}';
  `)
  for (const { id, name } of (await db.query('select id, name from public.producers')).rows) P[name.slice(-1)] = id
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
// Zapytanie do kilku producentów: jedna pozycja na producenta, z treścią jak z przeglądarki.
const TRESC = { date: '2026-12-08T20:00:00Z', form: { company: 'Serwis testowy' }, lines: [{ n: 1, code: 'HT-50-02', qty: 1, price: 690 }], total: 690 }
const reserve = (tx, ids) => tx.query('select * from public.create_rfqs($1::jsonb)', [JSON.stringify(ids.map((id) => ({ producer_id: id, content: TRESC })))])

test('konto z rolą Klient dostaje fikcyjne dane domyślne, ale nie traci własnych', async () => {
  const { rows } = await db.query(`select user_id, ${DANE} from public.profiles where user_id = any($1::uuid[]) order by user_id`, [[U.klient, U.klient2, U.producentD, U.nowy]])
  assert.deepEqual(Object.values(rows[0]).slice(1), FIRMA)
  assert.deepEqual(Object.values(rows[1]).slice(1), ['Firma klienta 2', FIRMA[1], FIRMA[2], FIRMA[3], FIRMA[4], 'Magazyn 2'])
  // Producent i konto bez roli danych firmy nie dostają.
  for (const r of rows.slice(2)) assert.deepEqual(Object.values(r).slice(1), [null, null, null, null, null, null])
  // Nadanie roli Klient później, np. w panelu „Konta i role”, też wypełnia puste pola.
  await db.transaction(async (tx) => {
    await tx.query(`update public.profiles set is_client = true where user_id = $1`, [U.nowy])
    const after = await tx.query(`select ${DANE} from public.profiles where user_id = $1`, [U.nowy])
    assert.deepEqual(Object.values(after.rows[0]), FIRMA)
    await tx.rollback()
  })
})

test('klient rezerwuje numery: jeden na producenta, wspólny rdzeń, adres BOK z bazy', async () => {
  const rows = await jako(token(U.klient), async (tx) => (await reserve(tx, [P.D, P.B])).rows)
  assert.equal(rows.length, 2)
  assert.match(rows[0].rfq_number, /^RFQ-\d{8}-\d{4,}-1$/)
  assert.equal(rows[1].rfq_number, rows[0].rfq_number.replace(/-1$/, '-2'))
  assert.deepEqual(rows.map((r) => [r.producer_id, r.bok_email]), [[P.D, 'part.park@proton.me'], [P.B, 'part.park@proton.me']])
  // Kolejna rezerwacja ma inny rdzeń numeru.
  const again = await jako(token(U.klient), async (tx) => {
    await reserve(tx, [P.D])
    return (await reserve(tx, [P.D])).rows
  })
  assert.match(again[0].rfq_number, /-1$/)
  assert.notEqual(again[0].rfq_number, rows[0].rfq_number)
})

test('limit: 20 wysyłek na konto w ciągu doby, zapytanie do dwóch producentów to dwie wysyłki', async () => {
  await jako(token(U.klient), async (tx) => {
    for (let i = 0; i < 9; i++) await reserve(tx, [P.B, P.D])
    await reserve(tx, [P.C])
    // 19 wysyłek: zostaje jedna, więc dwie naraz już nie przejdą.
    await tx.exec('savepoint s1')
    await assert.rejects(reserve(tx, [P.B, P.D]), (e) => e.message === 'Limit 20 zapytań na dobę jest wyczerpany.' && e.hint === 'limit')
    await tx.exec('rollback to savepoint s1')
    await reserve(tx, [P.D])
    await assert.rejects(reserve(tx, [P.D]), /Limit 20/)
  })
  // Limit liczy się dla konta: drugi klient wysyła normalnie.
  const other = await jako(token(U.klient2), async (tx) => (await reserve(tx, [P.D])).rows)
  assert.equal(other.length, 1)
})

test('rezerwacja: tylko klient z drugim składnikiem, tylko producenci opublikowanych produktów', async () => {
  for (const kto of [U.producentD, U.admin, U.nowy]) {
    await assert.rejects(jako(token(kto), (tx) => reserve(tx, [P.D])), /To konto nie może tworzyć zapytań/, `konto ${kto} zarezerwowało numer`)
  }
  await assert.rejects(jako(token(U.klient, 'aal1'), (tx) => reserve(tx, [P.D])), /drugim składnikiem/)
  await assert.rejects(jako(null, (tx) => reserve(tx, [P.D])), /permission denied/)
  await assert.rejects(jako(token(U.klient), (tx) => reserve(tx, ['00000000-0000-4000-8000-0000000000ff'])), /Nieznany producent/)
  await assert.rejects(jako(token(U.klient), (tx) => reserve(tx, [P.D, P.D])), /błędną listę/)
  await assert.rejects(jako(token(U.klient), (tx) => reserve(tx, [])), /błędną listę/)
})

test('do tabeli zapytań aplikacja nie zapisuje (odczyt: tests/lista-miniatury.test.mjs)', async () => {
  for (const kto of [U.klient, U.admin, U.producentD]) {
    await assert.rejects(
      jako(token(kto), (tx) => tx.query(`insert into public.rfq_sends (rfq_number, user_id, producer_id) values ('RFQ-x', $1, $2)`, [kto, P.D])),
      /permission denied/,
    )
    await assert.rejects(jako(token(kto), (tx) => tx.query(`update public.rfq_sends set offer_status = 'oferta wysłana'`)), /permission denied/)
    await assert.rejects(jako(token(kto), (tx) => tx.query(`delete from public.rfq_sends`)), /permission denied/)
  }
})

test('funkcja wysyłki przejmuje własny numer jeden raz i zapisuje wynik', async () => {
  const stan = await jako(token(U.klient), async (tx) => {
    const [r] = (await reserve(tx, [P.D])).rows
    const claim = (await tx.query('select public.claim_rfq_send($1) as c', [r.rfq_number])).rows[0].c
    assert.deepEqual(claim, { bok_email: 'part.park@proton.me', producer_name: 'Producent D', attempt: 1 })
    // Drugie przejęcie tego samego numeru: odmowa, więc ten sam numer nie wyjdzie dwa razy.
    await tx.exec('savepoint s1')
    await assert.rejects(tx.query('select public.claim_rfq_send($1)', [r.rfq_number]), /nie można wysłać/)
    await tx.exec('rollback to savepoint s1')
    await tx.query('select public.finish_rfq_send($1, true, $2)', [r.rfq_number, 'id wiadomości'])
    await tx.exec('reset role')
    return (await tx.query('select status, detail, finished_at is not null as done from public.rfq_sends where rfq_number = $1', [r.rfq_number])).rows[0]
  })
  assert.deepEqual(stan, { status: 'wysłane', detail: 'id wiadomości', done: true })
})

test('wysyłka później i ponowna: odrzucone albo utknięte zapytanie, aktualny adres BOK, najwyżej 5 prób', async () => {
  const wynik = await jako(token(U.klient), async (tx) => {
    const kroki = []
    const jakoKlient = async () => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(token(U.klient))])
      await tx.exec('set local role authenticated')
    }
    const claim = async (no) => (await tx.query('select public.claim_rfq_send($1) as c', [no])).rows[0].c
    const [r] = (await reserve(tx, [P.D])).rows
    // Zapytanie sprzed dwóch dni, a producent zmienił w tym czasie adres BOK.
    await tx.exec('reset role')
    await tx.query(`update public.rfq_sends set created_at = now() - interval '2 days' where rfq_number = $1`, [r.rfq_number])
    await tx.query(`update public.producers set bok_email = 'bok-nowy@producent-d.example' where id = $1`, [P.D])
    await jakoKlient()
    const c1 = await claim(r.rfq_number)
    kroki.push(`${c1.attempt}:${c1.bok_email}`)
    await tx.query('select public.finish_rfq_send($1, false, $2)', [r.rfq_number, 'HTTP 403'])
    // Utknięta wysyłka: przejęta 6 minut temu i bez wyniku.
    const c2 = await claim(r.rfq_number)
    kroki.push(String(c2.attempt))
    await tx.exec('reset role')
    await tx.query(`update public.rfq_sends set claimed_at = now() - interval '6 minutes' where rfq_number = $1`, [r.rfq_number])
    await jakoKlient()
    for (let i = 0; i < 3; i++) {
      const c = await claim(r.rfq_number)
      kroki.push(String(c.attempt))
      await tx.query('select public.finish_rfq_send($1, false, null)', [r.rfq_number])
    }
    await tx.exec('savepoint s1')
    await assert.rejects(claim(r.rfq_number), (e) => /Limit 5 prób/.test(e.message) && e.hint === 'attempts')
    await tx.exec('rollback to savepoint s1')
    // Wysłanego zapytania nie da się wysłać drugi raz.
    const [w] = (await reserve(tx, [P.B])).rows
    await claim(w.rfq_number)
    await tx.query('select public.finish_rfq_send($1, true, null)', [w.rfq_number])
    await tx.exec('savepoint s2')
    await assert.rejects(claim(w.rfq_number), /nie można wysłać/)
    await tx.exec('rollback to savepoint s2')
    await tx.exec('reset role')
    const stan = (await tx.query('select status, send_attempts from public.rfq_sends where rfq_number = $1', [r.rfq_number])).rows[0]
    return { kroki, stan }
  })
  assert.deepEqual(wynik, { kroki: ['1:bok-nowy@producent-d.example', '2', '3', '4', '5'], stan: { status: 'odrzucone', send_attempts: 5 } })
})

test('cudzego numeru nie da się przejąć ani zamknąć', async () => {
  const wynik = await jako(token(U.klient), async (tx) => {
    const [r] = (await reserve(tx, [P.D])).rows
    await tx.exec('reset role')
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(token(U.klient2))])
    await tx.exec('set local role authenticated')
    await tx.exec('savepoint s1')
    await assert.rejects(tx.query('select public.claim_rfq_send($1)', [r.rfq_number]), /nie można wysłać/)
    await tx.exec('rollback to savepoint s1')
    await tx.query('select public.finish_rfq_send($1, true, null)', [r.rfq_number])
    await tx.exec('reset role')
    return (await tx.query('select status from public.rfq_sends where rfq_number = $1', [r.rfq_number])).rows[0].status
  })
  assert.equal(wynik, 'utworzone')
  await assert.rejects(jako(token(U.klient, 'aal1'), (tx) => tx.query(`select public.claim_rfq_send('RFQ-20261208-0001-1')`)), /drugim składnikiem/)
})

test('producent zmienia adres BOK tylko swojego producenta; klient i administrator nie zmieniają', async () => {
  const zmiana = await jako(token(U.producentD), async (tx) => {
    const r = await tx.query(`update public.producers set bok_email = 'bok-d@firma.example' returning name`)
    return r.rows
  })
  assert.deepEqual(zmiana, [{ name: 'Producent D' }])
  for (const kto of [U.klient, U.admin]) {
    const r = await jako(token(kto), (tx) => tx.query(`update public.producers set bok_email = 'inny@firma.example'`))
    assert.equal(r.affectedRows, 0, `konto ${kto} zmieniło adres BOK`)
  }
  // Tylko kolumna adresu BOK: nazwy producenta zmienić nie można.
  await assert.rejects(jako(token(U.producentD), (tx) => tx.query(`update public.producers set name = 'Inna nazwa'`)), /permission denied/)
  await assert.rejects(jako(token(U.producentD), (tx) => tx.query(`update public.producers set bok_email = 'bez-malpy'`)), /producers_bok_email_format/)
  const bezKodu = await jako(token(U.producentD, 'aal1'), (tx) => tx.query(`update public.producers set bok_email = 'x@firma.example'`))
  assert.equal(bezKodu.affectedRows, 0)
})
