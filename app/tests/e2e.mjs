// Testy ekranów w przeglądarce (Playwright, Chromium): logowanie, ścieżka klienta „Produkt → Części → Zapytanie →
// Potwierdzenie” z plikami PDF, XML i ZIP, panel administratora „Konta i role” i sBoM Studio producenta
// z cennikiem i importem pliku STEP.
// Aplikacja jest budowana i podawana z nagłówkami z vercel.json, razem z Content-Security-Policy.
// Supabase zastępuje atrapa odpowiedzi HTTP w tym pliku: testy sprawdzają zachowanie ekranów,
// a reguły dostępu w bazie sprawdza osobno tests/rls.test.mjs.
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, existsSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { strFromU8, unzipSync } from 'fflate'
import { chromium } from 'playwright'

const APP = join(dirname(fileURLToPath(import.meta.url)), '..')
const API = 'https://partpark-test.supabase.co'
const DIST = join(APP, 'dist-test')
const PASSWORD = 'dobre-haslo-testowe'
const CODE = '123456'

let failed = 0
const ok = (cond, msg) => {
  if (!cond) {
    failed++
    console.log('  FAIL:', msg)
  }
}

// ---------- budowanie i serwer plików z nagłówkami jak na Vercel
execFileSync('npx', ['vite', 'build', '--outDir', 'dist-test', '--logLevel', 'error'], {
  cwd: APP,
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_SUPABASE_URL: API,
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_wartosc_testowa',
    VITE_ADMIN_CONTACT_EMAIL: 'administrator@partpark.example',
    // Udostępnia testom scenę modelu (window.__viewer), żeby mogły kliknąć konkretną część.
    VITE_E2E: '1',
  },
})
const HEADERS = Object.fromEntries(
  JSON.parse(readFileSync(join(APP, 'vercel.json'), 'utf8')).headers[0].headers.map((h) => [h.key, h.value]),
)
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8' }
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let file = join(DIST, path)
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html')
  res.writeHead(200, { ...HEADERS, 'content-type': MIME[extname(file)] ?? 'application/octet-stream' })
  res.end(readFileSync(file))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const ORIGIN = `http://127.0.0.1:${server.address().port}`

// ---------- atrapa Supabase
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = (user, aal) => {
  const now = Math.floor(Date.now() / 1000)
  const payload = { sub: user.id, email: user.email, role: 'authenticated', aal, amr: [{ method: 'password', timestamp: now }], iat: now, exp: now + 3600, session_id: 's-' + user.id }
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.podpis`
}
// W wersji demo adres BOK jest wspólny: skrzynka platformy part.park@proton.me (decyzja z 2026-12-08).
// Producent C nie ma adresu BOK: tak wygląda producent, któremu administrator jeszcze go nie wpisał.
const PRODUCERS = [
  { id: 'pr-b', name: 'Producent B', bok_email: 'part.park@proton.me' },
  { id: 'pr-c', name: 'Producent C', bok_email: null },
  { id: 'pr-d', name: 'Producent D', bok_email: 'part.park@proton.me' },
]
// Domyślne dane firmy konta klienta, wpisane przez administratora PartPark. Dane fikcyjne, bez osób i adresów.
const COMPANY = {
  company_name: 'Serwis testowy',
  contact_person: 'Kierownik utrzymania ruchu',
  tax_id: '0000000000',
  phone: '000 000 000',
  contact_email: 'serwis@firma.example',
  delivery_address: 'Hala 1, zakład testowy',
}
const PRODUCTS = [
  { id: 'p1', producer_id: 'pr-b', code: 'PT-2500', name: 'Wózek paletowy ręczny PT 2500', sbom_version: 2, sbom_published_on: '2026-11-03', producers: { name: 'Producent B' } },
  { id: 'p2', producer_id: 'pr-c', code: 'ER-300', name: 'Krzesło obrotowe Ergo 300', sbom_version: 7, sbom_published_on: '2026-11-15', producers: { name: 'Producent C' } },
  { id: 'p3', producer_id: 'pr-d', code: 'HT-50-160', name: 'Pompa odśrodkowa HT 50-160', sbom_version: 4, sbom_published_on: '2026-11-12', producers: { name: 'Producent D' } },
]
// Te same zasady co w bazie: klient i administrator widzą wszystkie (opublikowane) produkty,
// producent tylko produkty swojego producenta, konto bez roli nic.
// Role się sumują: administrator widzi wszystko, klient produkty z opublikowaną wersją sBoM, producent także swoje szkice.
const visible = (u, list = PRODUCTS) =>
  list.filter((p) => u.is_administrator || (u.is_client && p.sbom_version) || (u.producer_id && p.producer_id === u.producer_id))
const profile = (u) => ({ user_id: u.id, email: u.email, is_administrator: u.is_administrator, is_client: u.is_client, producer_id: u.producer_id, ...(u.company ?? {}) })

// Części, komplety i kształty modeli pochodzą z prawdziwych plików supabase/migrations i supabase/seed.sql,
// wczytanych do bazy w pamięci. Atrapa oddaje je w takim kształcie, w jakim zwraca je Data API.
async function pilotParts() {
  const root = join(APP, '..', 'supabase')
  const pg = new PGlite()
  await pg.exec(`
    create role anon nologin; create role authenticated nologin; create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
    grant usage on schema auth, public to anon, authenticated;`)
  for (const f of readdirSync(join(root, 'migrations')).sort()) await pg.exec(readFileSync(join(root, 'migrations', f), 'utf8'))
  await pg.exec(readFileSync(join(root, 'seed.sql'), 'utf8'))
  const { rows } = await pg.query(`
    select pr.code as product_code, p.id, p.key, p.group_name, p.name, p.is_spare, p.index_code,
           p.price_net::float8 as price_net, p.explode, p.geometry, p.sort_order,
           coalesce((
             select json_agg(json_build_object(
               'service_item_id', k.service_item_id, 'kit_part_id', k.kit_part_id, 'quantity', k.quantity::float8, 'required', k.required, 'sort_order', k.sort_order,
               'item', case when s.id is null then null
                            else json_build_object('code', s.code, 'name', s.name, 'price_net', s.price_net::float8) end)
               order by k.sort_order)
             from public.part_kit_items k left join public.service_items s on s.id = k.service_item_id
             where k.part_id = p.id), '[]'::json) as kit
    from public.parts p join public.products pr on pr.id = p.product_id
    order by pr.code, p.sort_order`)
  const services = (
    await pg.query(`
      select s.id, 'pr-' || lower(right(pr.name, 1)) as producer_id, s.code, s.name, s.price_net::float8 as price_net
      from public.service_items s join public.producers pr on pr.id = s.producer_id order by s.code`)
  ).rows
  await pg.close()
  const byCode = {}
  for (const { product_code, ...row } of rows) (byCode[product_code] ??= []).push(row)
  return { byCode, services }
}
const { byCode: PARTS, services: SERVICES } = await pilotParts()
const partId = (code, key) => PARTS[code].find((p) => p.key === key).id
function freshDb() {
  // Konto w atrapie ma te same cechy co profil w bazie: administrator, klient, przypisany producent.
  const u = (id, email, role, producer_id = null, factor = true) => ({ id, email, is_administrator: role === 'administrator', is_client: role === 'klient', producer_id, password: PASSWORD, factors: factor ? [{ id: 'f-' + id, factor_type: 'totp', status: 'verified' }] : [] })
  return {
    users: [
      { ...u('u-klient', 'klient@partpark.example', 'klient'), company: COMPANY },
      u('u-producent', 'producent@partpark.example', 'producent', 'pr-b'),
      u('u-admin', 'administrator@partpark.example', 'administrator'),
      u('u-nowy', 'nowy@partpark.example', 'klient', null, false),
      u('u-bezroli', 'bezroli@partpark.example', null),
      { ...u('u-zaproszony', 'zaproszony@partpark.example', 'klient', null, false), password: null },
    ],
    calls: [],
    // Kopie na jeden scenariusz: publikacja w sBoM Studio zmienia części i wersję produktu.
    products: structuredClone(PRODUCTS),
    parts: structuredClone(PARTS),
    services: structuredClone(SERVICES),
    drafts: {},
    priceLists: [],
    priceChanges: [],
    // Wysyłka e-mailem: `mail` włącza funkcję „wyslij-zapytanie” (bez niej odpowiada 404, jak przed wdrożeniem),
    // `bok` zmienia adres BOK producenta na jeden scenariusz, `usedToday` udaje wcześniejsze wysyłki konta.
    mail: false,
    mails: [],
    rfqSends: [],
    rfqSeq: 41,
    bok: {},
    usedToday: 0,
  }
}
const bokOf = (db, id) => (Object.hasOwn(db.bok, id) ? db.bok[id] : (PRODUCERS.find((x) => x.id === id)?.bok_email ?? null))
const publicUser = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: {}, user_metadata: {}, factors: u.factors, created_at: '2026-12-01T00:00:00Z' })
const session = (u, aal) => ({ access_token: jwt(u, aal), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + u.id, user: publicUser(u) })

async function handle(route, db) {
  const req = route.request()
  const url = new URL(req.url())
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
  const send = (status, body) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: body === undefined ? '' : JSON.stringify(body) })
  if (req.method() === 'OPTIONS') return send(204)
  const path = url.pathname
  const body = req.postData() ? JSON.parse(req.postData()) : {}
  const bearer = (req.headers()['authorization'] ?? '').replace(/^Bearer /, '')
  let claims = null
  try {
    claims = JSON.parse(Buffer.from(bearer.split('.')[1], 'base64url').toString())
  } catch {
    /* brak tokenu użytkownika */
  }
  const me = claims ? db.users.find((x) => x.id === claims.sub) : null
  const owns = (u, productId) => u.producer_id !== null && db.products.some((p) => p.id === productId && p.producer_id === u.producer_id)
  db.calls.push({ method: req.method(), path, aal: claims?.aal ?? null })

  if (path === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
    if (body.email === 'limit@partpark.example') return send(429, { code: 429, error_code: 'over_request_rate_limit', msg: 'Too many requests' })
    const u = db.users.find((x) => x.email === body.email && x.password && x.password === body.password)
    return u ? send(200, session(u, 'aal1')) : send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
  }
  if (path === '/auth/v1/verify') {
    const u = db.users.find((x) => x.id === 'u-zaproszony')
    return body.token_hash === 'dobry-token' ? send(200, session(u, 'aal1')) : send(403, { code: 403, error_code: 'otp_expired', msg: 'Email link is invalid or has expired' })
  }
  if (path === '/auth/v1/logout') return send(204)
  if (!me) return send(401, { code: 401, error_code: 'no_authorization', msg: 'No user' })
  if (path === '/auth/v1/user' && req.method() === 'GET') return send(200, publicUser(me))
  if (path === '/auth/v1/user' && req.method() === 'PUT') {
    if (body.password === 'haslo-ktore-wycieklo') return send(422, { code: 422, error_code: 'weak_password', msg: 'Password is known to be weak', weak_password: { reasons: ['pwned'] } })
    me.password = body.password
    return send(200, publicUser(me))
  }
  if (path === '/auth/v1/factors' && req.method() === 'POST') {
    const f = { id: 'f-new-' + me.factors.length, factor_type: 'totp', status: 'unverified' }
    me.factors.push(f)
    return send(200, { id: f.id, type: 'totp', totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#fff"/><rect x="2" y="2" width="6" height="6" fill="#000"/></svg>', secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/PartPark:test?secret=JBSWY3DPEHPK3PXP' } })
  }
  const factor = path.match(/^\/auth\/v1\/factors\/([^/]+)(\/challenge|\/verify)?$/)
  if (factor) {
    const f = me.factors.find((x) => x.id === factor[1])
    if (!f) return send(404, { code: 404, error_code: 'mfa_factor_not_found', msg: 'Factor not found' })
    if (req.method() === 'DELETE') {
      me.factors = me.factors.filter((x) => x !== f)
      return send(200, { id: f.id })
    }
    if (factor[2] === '/challenge') return send(200, { id: 'ch-' + f.id, type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 })
    if (body.code !== CODE) return send(422, { code: 422, error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' })
    f.status = 'verified'
    return send(200, session(me, 'aal2'))
  }
  // Data API: bez drugiego składnika zwraca pusty wynik, tak jak reguły dostępu w bazie.
  if (path === '/rest/v1/profiles') {
    if (claims.aal !== 'aal2') return send(200, [])
    const target = db.users.find((x) => 'eq.' + x.id === url.searchParams.get('user_id'))
    if (req.method() === 'PATCH') {
      // Jak w bazie: prawo zapisu obejmuje tylko rolę klienta i producenta, a zmienia wyłącznie administrator (każde konto).
      if (Object.keys(body).some((k) => k !== 'is_client' && k !== 'producer_id')) return send(403, { code: '42501', message: 'permission denied for table profiles' })
      if (!me.is_administrator || !target) return send(200, [])
      if (body.producer_id !== null && !PRODUCERS.some((x) => x.id === body.producer_id)) return send(409, { code: '23503', message: 'violates foreign key constraint' })
      target.is_client = body.is_client === true
      target.producer_id = body.producer_id
      return send(200, [profile(target)])
    }
    // Każde konto ma profil, także konto bez roli. Administrator widzi wszystkie, pozostali tylko swój.
    if (target) return send(200, target === me || me.is_administrator ? [profile(target)] : [])
    const rows = me.is_administrator ? db.users : [me]
    return send(200, rows.map(profile).sort((a, b) => a.email.localeCompare(b.email)))
  }
  if (path === '/rest/v1/producers') {
    if (claims.aal !== 'aal2') return send(200, [])
    const id = url.searchParams.get('id') ?? ''
    if (req.method() === 'PATCH') {
      // Jak w bazie: prawo zapisu tylko do adresu BOK, reguła dopuszcza wyłącznie własnego producenta.
      if (Object.keys(body).some((k) => k !== 'bok_email')) return send(403, { code: '42501', message: 'permission denied for table producers' })
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.bok_email ?? '')) return send(400, { code: '23514', message: 'violates check constraint "producers_bok_email_format"' })
      if (!me.producer_id || id !== 'eq.' + me.producer_id) return send(200, [])
      db.bok[me.producer_id] = body.bok_email
      return send(200, [{ bok_email: body.bok_email }])
    }
    const mine = visible(me, db.products).map((p) => p.producer_id)
    const wanted = id.match(/^in\.\((.*)\)$/)?.[1].split(',') ?? (id.startsWith('eq.') ? [id.slice(3)] : null)
    const own = (x) => me.producer_id === x.id
    return send(
      200,
      PRODUCERS.filter((x) => (me.is_administrator || own(x) || mine.includes(x.id)) && (!wanted || wanted.includes(x.id))).map((x) => ({ ...x, bok_email: bokOf(db, x.id) })),
    )
  }
  if (path === '/rest/v1/parts') {
    if (claims.aal !== 'aal2') return send(200, [])
    const pid = url.searchParams.get('product_id')
    const seen = visible(me, db.products)
    // Cennik: części zamienne z indeksem, ceną i nazwą produktu.
    if (!pid && (url.searchParams.get('select') ?? '').includes('price_net'))
      return send(200, seen.filter((p) => !url.searchParams.get('products.producer_id') || 'eq.' + p.producer_id === url.searchParams.get('products.producer_id')).flatMap((p) => db.parts[p.code].filter((x) => x.is_spare).map((x) => ({ index_code: x.index_code, name: x.name, price_net: x.price_net, products: { name: p.name, producer_id: p.producer_id } }))))
    if (!pid) return send(200, seen.flatMap((p) => db.parts[p.code].map((x) => ({ product_id: p.id, is_spare: x.is_spare }))))
    const product = db.products.find((p) => 'eq.' + p.id === pid)
    return send(200, product && seen.includes(product) ? db.parts[product.code] : [])
  }
  if (path === '/rest/v1/products') {
    // Filtry z adresu działają jak w bazie: katalog pyta o opublikowane, sBoM Studio o produkty swojego producenta.
    const producer = url.searchParams.get('producer_id')
    const published = url.searchParams.get('sbom_version') === 'not.is.null'
    const rows = claims.aal === 'aal2' ? visible(me, db.products).filter((p) => (!producer || 'eq.' + p.producer_id === producer) && (!published || p.sbom_version)) : []
    return send(200, rows.sort((a, b) => a.name.localeCompare(b.name, 'pl')))
  }
  // sBoM Studio: te same granice co w bazie. Wersję roboczą i publikację ma tylko producent swojego produktu.
  if (path === '/rest/v1/service_items') {
    if (claims.aal !== 'aal2') return send(200, [])
    if (req.method() === 'POST') {
      if (!me.producer_id || body.producer_id !== me.producer_id) return send(403, { code: '42501', message: 'new row violates row-level security policy' })
      if (db.services.some((x) => x.producer_id === body.producer_id && x.code === body.code)) return send(409, { code: '23505', message: 'duplicate key value' })
      const row = { id: 'srv-' + db.services.length, ...body }
      db.services.push(row)
      return send(201, [row])
    }
    const wanted = url.searchParams.get('producer_id')
    return send(200, db.services.filter((x) => (!wanted || 'eq.' + x.producer_id === wanted) && x.producer_id === me.producer_id))
  }
  if (path === '/rest/v1/sbom_drafts') {
    if (claims.aal !== 'aal2') return send(200, [])
    const pid = (url.searchParams.get('product_id') ?? '').replace('eq.', '')
    if (req.method() === 'POST') {
      if (!owns(me, body.product_id)) return send(403, { code: '42501', message: 'new row violates row-level security policy' })
      db.drafts[body.product_id] = body.changes
      return send(201)
    }
    if (req.method() === 'DELETE') {
      if (owns(me, pid)) delete db.drafts[pid]
      return send(204)
    }
    const mine = Object.entries(db.drafts).filter(([id]) => owns(me, id) && (!pid || id === pid))
    return send(200, mine.map(([product_id, changes]) => ({ product_id, changes })))
  }
  if (path === '/rest/v1/rpc/publish_sbom') {
    const product = db.products.find((x) => x.id === body.p_product)
    if (claims.aal !== 'aal2' || !product || !owns(me, product.id)) return send(403, { code: '42501', message: 'To konto nie może opublikować tego produktu.' })
    const parts = structuredClone(db.parts[product.code])
    for (const [id, c] of Object.entries(db.drafts[product.id] ?? {})) {
      const part = parts.find((x) => x.id === id)
      if (!part) return send(400, { code: '23514', message: 'Wersja robocza wskazuje element spoza tego produktu.' })
      if (c.name !== undefined) part.name = c.name
      if (c.is_spare !== undefined) part.is_spare = c.is_spare
      if ('index_code' in c) part.index_code = c.index_code
      if ('price_net' in c) part.price_net = c.price_net
      if (c.kit)
        part.kit = c.kit.map((k, i) => {
          const item = db.services.find((x) => x.id === k.service_item_id)
          return { ...k, sort_order: i + 1, item: item ? { code: item.code, name: item.name, price_net: item.price_net } : null }
        })
    }
    for (const part of parts) part.kit = part.is_spare ? part.kit.filter((k) => !k.kit_part_id || parts.find((x) => x.id === k.kit_part_id)?.is_spare) : []
    if (parts.some((x) => x.is_spare && (!x.index_code || x.price_net === null))) return send(400, { code: '23514', message: 'parts_czesc_zamienna_ma_indeks_i_cene' })
    db.parts[product.code] = parts
    product.sbom_version = (product.sbom_version ?? 0) + 1
    product.sbom_published_on = '2026-12-06'
    delete db.drafts[product.id]
    return send(200, product.sbom_version)
  }
  // Cennik: wersje i historię widzi tylko producent, a ceny zmienia tylko publikacja cennika.
  if (path === '/rest/v1/price_lists' || path === '/rest/v1/price_changes') {
    if (claims.aal !== 'aal2' || !me.producer_id) return send(200, [])
    const lists = db.priceLists.filter((l) => l.producer_id === me.producer_id)
    return send(200, path === '/rest/v1/price_lists' ? lists : db.priceChanges.filter((c) => lists.some((l) => l.id === c.price_list_id)))
  }
  if (path === '/rest/v1/rpc/publish_prices') {
    if (claims.aal !== 'aal2' || !me.producer_id) return send(403, { code: '42501', message: 'To konto nie może opublikować cennika.' })
    const list = { id: 'pl-' + db.priceLists.length, producer_id: me.producer_id, version: db.priceLists.filter((l) => l.producer_id === me.producer_id).length + 1, published_on: '2026-12-06' }
    const changes = []
    for (const { code, price_net } of body.p_prices) {
      const targets = [
        ...db.services.filter((x) => x.producer_id === me.producer_id && x.code === code),
        ...visible(me, db.products).flatMap((p) => db.parts[p.code].filter((x) => x.is_spare && x.index_code === code)),
      ]
      if (!targets.length) return send(400, { code: '23514', message: 'Nieznany indeks: ' + code })
      if (targets[0].price_net !== price_net) changes.push({ price_list_id: list.id, code, old_price: targets[0].price_net, new_price: price_net, targets })
    }
    if (!changes.length) return send(400, { code: 'P0002', message: 'Nie ma zmian cen do opublikowania.' })
    for (const c of changes) for (const target of c.targets) target.price_net = c.new_price
    // Cena indeksu serwisowego jest też w kompletach części, tak jak w odpowiedzi prawdziwej bazy.
    for (const p of visible(me, db.products)) for (const part of db.parts[p.code]) for (const k of part.kit) if (k.item) k.item.price_net = db.services.find((x) => x.id === k.service_item_id)?.price_net ?? k.item.price_net
    db.priceLists.push(list)
    db.priceChanges.push(...changes.map((c) => ({ price_list_id: c.price_list_id, code: c.code, old_price: c.old_price, new_price: c.new_price })))
    return send(200, list.version)
  }
  // Wysyłka e-mailem: rezerwacja numerów w bazie (limit 20 na dobę) i funkcja „wyslij-zapytanie”.
  if (path === '/rest/v1/rpc/create_rfqs') {
    if (claims.aal !== 'aal2') return send(403, { code: '42501', message: 'Zapytanie wymaga logowania z drugim składnikiem.' })
    if (!me.is_client) return send(403, { code: '42501', message: 'To konto nie może tworzyć zapytań.' })
    const items = body.p_items
    const used = db.usedToday + db.rfqSends.filter((x) => x.user_id === me.id).length
    if (used + items.length > 20) return send(400, { code: '23514', message: 'Limit 20 zapytań na dobę jest wyczerpany.', hint: 'limit', details: null })
    const core = String(++db.rfqSeq).padStart(4, '0')
    const stamp = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' }).replaceAll('-', '')
    return send(
      200,
      items.map((it, i) => {
        const row = {
          rfq_number: `RFQ-${stamp}-${core}-${i + 1}`,
          user_id: me.id,
          producer_id: it.producer_id,
          bok_email: bokOf(db, it.producer_id),
          status: 'utworzone',
          content: it.content,
          offer_status: null,
          offer_status_at: null,
          created_at: new Date(Date.now() + db.rfqSends.length).toISOString(),
        }
        db.rfqSends.push(row)
        return { producer_id: row.producer_id, rfq_number: row.rfq_number, bok_email: row.bok_email }
      }),
    )
  }
  // Lista zapytań: klient widzi swoje, producent zapytania do swojego producenta (jak reguły w bazie).
  if (path === '/rest/v1/rfq_sends') {
    if (claims.aal !== 'aal2') return send(200, [])
    const user = url.searchParams.get('user_id')
    const producer = url.searchParams.get('producer_id')
    const rows = db.rfqSends
      .filter((x) => x.user_id === me.id || (me.producer_id && x.producer_id === me.producer_id))
      .filter((x) => (!user || 'eq.' + x.user_id === user) && (!producer || 'eq.' + x.producer_id === producer))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((x) => ({ ...x, producers: { name: PRODUCERS.find((p) => p.id === x.producer_id)?.name ?? '' } }))
    return send(200, rows)
  }
  if (path === '/rest/v1/rpc/set_offer_status') {
    const row = db.rfqSends.find((x) => x.rfq_number === body.p_number)
    if (claims.aal !== 'aal2' || !row || !me.producer_id || row.producer_id !== me.producer_id) return send(403, { code: '42501', message: 'To konto nie może zmienić statusu tego zapytania.' })
    row.offer_status = body.p_status
    row.offer_status_at = new Date().toISOString()
    return send(204)
  }
  if (path === '/rest/v1/rpc/set_product_thumbnail') {
    const product = db.products.find((x) => x.id === body.p_product)
    if (claims.aal !== 'aal2' || !product || product.producer_id !== me.producer_id) return send(403, { code: '42501', message: 'To konto nie może zmienić miniatury tego produktu.' })
    if (!/^data:image\/(webp|png|jpeg);base64,/.test(body.p_thumbnail ?? '')) return send(400, { code: '23514', message: 'products_thumbnail_format' })
    product.thumbnail = body.p_thumbnail
    return send(204)
  }
  if (path === '/functions/v1/wyslij-zapytanie') {
    if (!db.mail) return send(404, { code: 'NOT_FOUND', message: 'Requested function was not found' })
    if (req.method() === 'GET') return send(200, { ready: true })
    // Przejęcie numeru jak w bazie: własne zapytanie, jeszcze nie wysłane albo odrzucone, najwyżej 5 prób,
    // adres BOK aktualny u producenta.
    const row = db.rfqSends.find((x) => x.rfq_number === body.number && x.user_id === me.id)
    const attempts = row?.send_attempts ?? 0
    if (claims.aal !== 'aal2' || !row || attempts >= 5 || !['utworzone', 'odrzucone'].includes(row.status)) {
      const reason = row && attempts >= 5 && row.status !== 'wysłane' ? 'Limit 5 prób wysyłki tego zapytania jest wyczerpany.' : 'Tego zapytania nie można wysłać.'
      return send(403, { ok: false, reason })
    }
    Object.assign(row, { send_attempts: attempts + 1, claimed_at: new Date().toISOString(), bok_email: bokOf(db, row.producer_id) })
    row.status = 'odrzucone'
    row.finished_at = new Date().toISOString()
    if (!row.bok_email) return send(200, { ok: false, to: null, reason: 'Producent nie ma adresu biura obsługi klienta.' })
    // Tryb testowy usługi pocztowej: wysyła tylko na skrzynkę właściciela konta usługi.
    if (row.bok_email !== 'part.park@proton.me') return send(200, { ok: false, to: row.bok_email, reason: 'Serwer poczty odrzucił wiadomość.' })
    row.status = 'wysłane'
    db.mails.push({ to: row.bok_email, number: body.number, replyTo: body.replyTo, xml: body.xml, pdf: Buffer.from(body.pdf, 'base64') })
    return send(200, { ok: true, to: row.bok_email })
  }
  // Nowy produkt z importu: szkic bez wersji sBoM, elementy partiami, usuwanie tylko szkicu.
  if (path.startsWith('/rest/v1/rpc/')) {
    if (claims.aal !== 'aal2' || !me.producer_id) return send(403, { code: '42501', message: 'To konto nie może zmieniać modeli.' })
    if (path.endsWith('/import_model')) {
      if (db.products.some((p) => p.producer_id === me.producer_id && p.code === body.p_code)) return send(409, { code: '23505', message: 'Produkt o tym kodzie już istnieje.' })
      const product = { id: 'p-nowy-' + db.products.length, producer_id: me.producer_id, code: body.p_code, name: body.p_name, sbom_version: null, sbom_published_on: null, producers: { name: PRODUCERS.find((x) => x.id === me.producer_id).name } }
      db.products.push(product)
      db.parts[product.code] = []
      return send(200, product.id)
    }
    const product = db.products.find((p) => p.id === body.p_product && p.producer_id === me.producer_id && !p.sbom_version)
    if (!product) return send(403, { code: '42501', message: 'Tylko własny szkic.' })
    if (path.endsWith('/import_parts')) {
      const list = db.parts[product.code]
      for (const part of body.p_parts) list.push({ id: `${product.id}-${part.key}`, key: part.key, group_name: 'Import STEP', name: part.name, is_spare: false, index_code: null, price_net: null, explode: part.explode, geometry: part.geometry, sort_order: list.length + 1, kit: [] })
      return send(200, body.p_parts.length)
    }
    if (path.endsWith('/delete_draft_model')) {
      db.products.splice(db.products.indexOf(product), 1)
      delete db.parts[product.code]
      delete db.drafts[product.id]
      return send(204)
    }
  }
  return send(404, { msg: 'atrapa nie zna ' + path })
}

// ---------- narzędzia testów
// Domyślnie Chromium pobrane przez Playwright. Zmienna PW_CHANNEL wybiera przeglądarkę z systemu
// (msedge albo chrome), gdy Chromium nie da się pobrać.
const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {})
async function open(path = '/', { offline = false, viewport = { width: 390, height: 844 } } = {}) {
  // Zmienna COLOR_SCHEME=dark uruchamia scenariusze w ciemnym motywie (do przeglądu zrzutów).
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: process.env.SHOTS ? 2 : 1, colorScheme: process.env.COLOR_SCHEME === 'dark' ? 'dark' : 'light' })
  const db = freshDb()
  const problems = []
  await ctx.route(API + '/**', (route) => (offline ? route.abort('internetdisconnected') : handle(route, db)))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push('console: ' + m.text())
  })
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => console.error('CSP: ' + e.violatedDirective + ' ' + e.blockedURI)))
  await page.goto(ORIGIN + path)
  const title = () => page.locator('h1').first().innerText()
  const alert = async () => ((await page.locator('[role=alert]').count()) ? page.locator('[role=alert]').first().innerText() : '')
  const signIn = async (email, password = PASSWORD) => {
    await page.fill('#email', email)
    await page.fill('#password', password)
    await page.click('button[type=submit]')
  }
  const code = async (value = CODE) => {
    await page.fill('#code', value)
    await page.click('button[type=submit]')
  }
  const rest = () => db.calls.filter((c) => c.path.startsWith('/rest/'))
  return { ctx, page, db, problems, title, alert, signIn, code, rest }
}
// Z ustawioną zmienną SHOTS (katalog) testy zapisują zrzuty ekranu do przeglądu.
const snap = async (t, name, fullPage = false) => {
  if (process.env.SHOTS) await t.page.screenshot({ path: join(process.env.SHOTS, name + '.png'), fullPage })
}
const waitTitle = (t, text) => t.page.waitForFunction((x) => document.querySelector('h1')?.textContent === x, text, { timeout: 8000 })
// Zmienna E2E_ONLY (fragment nazwy) uruchamia tylko pasujące scenariusze.
async function scenario(name, fn) {
  if (process.env.E2E_ONLY && !name.includes(process.env.E2E_ONLY)) return
  const before = failed
  try {
    await fn()
  } catch (e) {
    failed++
    const where = String(e.stack).match(/e2e\.mjs:(\d+)/)?.[1]
    console.log('  FAIL (wyjątek):', String(e.message).split('\n')[0], where ? `(wiersz ${where})` : '')
  }
  console.log(failed === before ? 'ok  ' : 'FAIL', name)
}

// ---------- scenariusze
await scenario('ekran startowy: logowanie bez danych, rejestracji i odzyskiwania hasła', async () => {
  const t = await open()
  await waitTitle(t, 'Zaloguj się')
  ok((await t.page.getAttribute('#email', 'autocomplete')) === 'username', 'autocomplete e-mail')
  ok((await t.page.getAttribute('#password', 'autocomplete')) === 'current-password', 'autocomplete hasło')
  ok((await t.page.getAttribute('#password', 'type')) === 'password', 'hasło zakryte')
  const text = await t.page.locator('body').innerText()
  await snap(t, '1-logowanie')
  ok(!/zarejestruj|załóż konto|nie pamiętam/i.test(text), 'ekran ma rejestrację albo odzyskiwanie hasła')
  ok(/administrator@partpark\.example/.test(text), 'brak kontaktu do administratora')
  ok(t.rest().length === 0, 'zapytanie o dane przed logowaniem')
  await t.page.click('.password-field .link')
  ok((await t.page.getAttribute('#password', 'type')) === 'text', '„Pokaż hasło” nie odsłania')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('błędne hasło i nieznany e-mail dają ten sam komunikat, hasło jest czyszczone', async () => {
  const t = await open()
  await waitTitle(t, 'Zaloguj się')
  await t.signIn('klient@partpark.example', 'zle-haslo')
  await t.page.waitForSelector('[role=alert]')
  const a = await t.alert()
  ok(a.includes('Nieprawidłowy e-mail lub hasło.'), 'komunikat: ' + a)
  ok((await t.page.inputValue('#password')) === '', 'hasło nie zostało wyczyszczone')
  ok((await t.page.inputValue('#email')) === 'klient@partpark.example', 'e-mail nie został')
  ok(await t.page.evaluate(() => document.activeElement?.id === 'password'), 'fokus nie wrócił do hasła')
  await t.signIn('nie-ma-takiego@partpark.example')
  await t.page.waitForTimeout(400)
  ok((await t.alert()) === a, 'inny komunikat dla nieznanego e-maila: ' + (await t.alert()))
  ok((await t.title()) === 'Zaloguj się' && t.rest().length === 0, 'wyjście poza ekran logowania')
  await t.ctx.close()
})

await scenario('limit prób i brak połączenia mają własne komunikaty', async () => {
  const t = await open()
  await waitTitle(t, 'Zaloguj się')
  await t.signIn('limit@partpark.example')
  await t.page.waitForSelector('[role=alert]')
  ok((await t.alert()).includes('Zbyt wiele prób'), 'limit: ' + (await t.alert()))
  await t.ctx.close()
  const o = await open('/', { offline: true })
  await waitTitle(o, 'Zaloguj się')
  await o.signIn('klient@partpark.example')
  await o.page.waitForSelector('[role=alert]', { timeout: 20000 })
  ok((await o.alert()).includes('Nie udało się połączyć'), 'połączenie: ' + (await o.alert()))
  ok((await o.page.inputValue('#email')) === 'klient@partpark.example', 'e-mail nie został po błędzie połączenia')
  await o.ctx.close()
})

await scenario('klient: hasło, kod, katalog ze wszystkimi opublikowanymi produktami, wylogowanie', async () => {
  const t = await open()
  await waitTitle(t, 'Zaloguj się')
  await t.signIn('klient@partpark.example')
  await waitTitle(t, 'Wpisz kod z aplikacji uwierzytelniającej')
  ok(t.rest().length === 0, 'zapytanie o dane przed kodem')
  ok((await t.page.getAttribute('#code', 'autocomplete')) === 'one-time-code' && (await t.page.getAttribute('#code', 'inputmode')) === 'numeric', 'atrybuty pola kodu')
  ok((await t.page.locator('.qr').count()) === 0, 'kod QR przy kolejnym logowaniu')
  await t.code('000000')
  await t.page.waitForSelector('[role=alert]')
  await snap(t, '2-kod-blad')
  ok((await t.alert()).includes('Kod jest nieprawidłowy albo wygasł'), 'komunikat kodu: ' + (await t.alert()))
  ok((await t.page.inputValue('#code')) === '' && t.rest().length === 0, 'kod nie wyczyszczony albo dane po złym kodzie')
  await t.code()
  await waitTitle(t, 'Katalog')
  await t.page.waitForSelector('.products li')
  await snap(t, '3-katalog-klienta')
  const body = await t.page.locator('body').innerText()
  ok((await t.page.locator('.products li').count()) === 3, 'katalog klienta: ' + body.slice(0, 200))
  ok(['Pompa odśrodkowa HT 50-160', 'Wózek paletowy ręczny PT 2500', 'Krzesło obrotowe Ergo 300'].every((n) => body.includes(n)), 'klient nie widzi wszystkich opublikowanych produktów')
  ok(body.includes('Klient') && body.includes('klient@partpark.example'), 'nagłówek z rolą i adresem')
  ok(t.rest().every((c) => c.aal === 'aal2'), 'zapytanie o dane bez drugiego składnika')
  await t.page.reload()
  await waitTitle(t, 'Katalog')
  const second = await t.ctx.newPage()
  await second.goto(ORIGIN)
  await second.waitForFunction(() => document.querySelector('h1')?.textContent === 'Zaloguj się')
  await second.close()
  await t.page.click('.hdr .secondary')
  await waitTitle(t, 'Zaloguj się')
  ok((await t.page.locator('[role=status]').count()) === 0, 'komunikat o wygaśnięciu po zwykłym wylogowaniu')
  ok(t.db.calls.some((c) => c.path === '/auth/v1/logout'), 'brak żądania wylogowania')
  ok(await t.page.evaluate(() => Object.keys(sessionStorage).every((k) => !sessionStorage.getItem(k)?.includes('access_token'))), 'token został w pamięci karty')
  ok(await t.page.evaluate(() => Object.keys(localStorage).length === 0), 'coś zapisano w localStorage')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('producent i administrator trafiają na swoje ekrany', async () => {
  const p = await open()
  await waitTitle(p, 'Zaloguj się')
  await p.signIn('producent@partpark.example')
  await waitTitle(p, 'Wpisz kod z aplikacji uwierzytelniającej')
  await p.code()
  await waitTitle(p, 'sBoM Studio · Repozytorium')
  await p.page.waitForSelector('.repo li')
  const pb = await p.page.locator('body').innerText()
  ok((await p.page.locator('.repo li').count()) === 1 && pb.includes('Wózek paletowy') && pb.includes('Producent B') && !pb.includes('Pompa'), 'ekran producenta: ' + pb.slice(0, 200))
  await p.ctx.close()
  const a = await open()
  await waitTitle(a, 'Zaloguj się')
  await a.signIn('administrator@partpark.example')
  await waitTitle(a, 'Wpisz kod z aplikacji uwierzytelniającej')
  await a.code()
  await waitTitle(a, 'Administracja platformy')
  await a.page.waitForSelector('.products li')
  await snap(a, '5-administrator')
  ok((await a.page.locator('.products li').count()) === 3, 'administrator nie widzi trzech produktów')
  ok((await a.page.locator('.tiles dd').allInnerTexts()).join('/') === '3/1/1/1', 'kafle kont: ' + (await a.page.locator('.tiles dd').allInnerTexts()).join('/'))
  ok(!a.problems.length, a.problems.join(' | '))
  await a.ctx.close()
})

await scenario('pierwsze logowanie: kod QR, klucz na żądanie, potem ekran roli', async () => {
  const t = await open()
  await waitTitle(t, 'Zaloguj się')
  await t.signIn('nowy@partpark.example')
  await waitTitle(t, 'Dodaj aplikację uwierzytelniającą')
  await t.page.waitForSelector('.qr img')
  ok(await t.page.locator('.qr img').evaluate((i) => i.complete && i.naturalWidth > 0), 'kod QR się nie wczytał')
  ok(!(await t.page.locator('body').innerText()).includes('JBSW'), 'klucz widoczny bez kliknięcia')
  await t.page.click('.steps .link')
  await snap(t, '4-pierwsze-logowanie')
  ok((await t.page.locator('.secret code').innerText()) === 'JBSW Y3DP EHPK 3PXP', 'klucz w grupach po cztery znaki')
  ok(t.rest().length === 0, 'zapytanie o dane przed dodaniem aplikacji')
  await t.code()
  await waitTitle(t, 'Katalog')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('link zaproszenia: ustawienie hasła, potem aplikacja uwierzytelniająca', async () => {
  const d = freshDb()
  const u = d.users.find((x) => x.id === 'u-zaproszony')
  const t = await open(`/#access_token=${jwt(u, 'aal1')}&refresh_token=r-x&expires_in=3600&token_type=bearer&type=invite`)
  await waitTitle(t, 'Ustaw hasło')
  ok(!(await t.page.evaluate(() => location.hash.includes('access_token'))), 'token został w adresie strony')
  await t.page.fill('#new-password', 'krotkie')
  await t.page.fill('#repeat-password', 'krotkie')
  await t.page.click('button[type=submit]')
  ok((await t.alert()).includes('Hasło jest za słabe'), 'krótkie hasło: ' + (await t.alert()))
  await t.page.fill('#new-password', 'dlugie-haslo-numer-1')
  await t.page.fill('#repeat-password', 'dlugie-haslo-numer-2')
  await t.page.click('button[type=submit]')
  ok((await t.alert()).includes('muszą być takie same'), 'różne hasła: ' + (await t.alert()))
  ok(!t.db.calls.some((c) => c.method === 'PUT'), 'hasło wysłane mimo błędu w formularzu')
  await t.page.fill('#new-password', 'haslo-ktore-wycieklo')
  await t.page.fill('#repeat-password', 'haslo-ktore-wycieklo')
  await t.page.click('button[type=submit]')
  await t.page.waitForFunction(() => document.querySelector('[role=alert]')?.textContent?.includes('za słabe'))
  await t.page.reload()
  await waitTitle(t, 'Ustaw hasło')
  await t.page.fill('#new-password', PASSWORD)
  await t.page.fill('#repeat-password', PASSWORD)
  await t.page.click('button[type=submit]')
  await waitTitle(t, 'Dodaj aplikację uwierzytelniającą')
  await t.page.waitForSelector('.qr img')
  await t.code()
  await waitTitle(t, 'Katalog')
  await t.page.waitForSelector('.products li')
  ok((await t.page.locator('.products li').count()) === 3, 'zaproszony klient nie widzi katalogu')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('link z tokenem: potwierdzenie dopiero po kliknięciu; link wygasły wraca do logowania', async () => {
  const t = await open('/?token_hash=dobry-token&type=invite')
  await waitTitle(t, 'Ustaw hasło do konta PartPark')
  await t.page.waitForTimeout(500)
  ok(!t.db.calls.some((c) => c.path === '/auth/v1/verify'), 'token zużyty bez kliknięcia')
  await t.page.click('button.primary')
  await waitTitle(t, 'Ustaw hasło')
  ok(!(await t.page.evaluate(() => location.search.includes('token_hash'))), 'token został w adresie strony')
  await t.ctx.close()
  const bad = await open('/?token_hash=zly-token&type=recovery')
  await waitTitle(bad, 'Ustaw hasło do konta PartPark')
  await bad.page.click('button.primary')
  await waitTitle(bad, 'Zaloguj się')
  ok((await bad.page.locator('[role=status]').innerText()).includes('Link wygasł'), 'brak informacji o wygasłym linku')
  await bad.ctx.close()
  const expired = await open('/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')
  await waitTitle(expired, 'Zaloguj się')
  ok((await expired.page.locator('[role=status]').innerText()).includes('Link wygasł'), 'brak informacji po błędzie w adresie')
  ok(!(await expired.page.evaluate(() => location.hash.includes('error'))), 'błąd został w adresie strony')
  await expired.ctx.close()
})

await scenario('konto bez roli widzi informację i żadnych produktów; „Wróć do logowania” kończy sesję', async () => {
  const t = await open()
  await waitTitle(t, 'Zaloguj się')
  await t.signIn('bezroli@partpark.example')
  await waitTitle(t, 'Wpisz kod z aplikacji uwierzytelniającej')
  await t.code()
  await waitTitle(t, 'Konto bez nadanej roli')
  ok((await t.page.locator('.products li').count()) === 0, 'produkty dla konta bez roli')
  await t.ctx.close()
  const b = await open()
  await waitTitle(b, 'Zaloguj się')
  await b.signIn('klient@partpark.example')
  await waitTitle(b, 'Wpisz kod z aplikacji uwierzytelniającej')
  await b.page.click('.auth-card > .link')
  await waitTitle(b, 'Zaloguj się')
  ok(b.db.calls.some((c) => c.path === '/auth/v1/logout') && (await b.page.locator('[role=status]').count()) === 0, 'powrót do logowania bez wylogowania albo z komunikatem')
  await b.page.reload()
  await waitTitle(b, 'Zaloguj się')
  await b.ctx.close()
})

await scenario('klient na komputerze: karta produktu otwiera model, część z kompletem, ceny poglądowe', async () => {
  const t = await open('/', { viewport: { width: 1280, height: 800 } })
  await waitTitle(t, 'Zaloguj się')
  await t.signIn('klient@partpark.example')
  await waitTitle(t, 'Wpisz kod z aplikacji uwierzytelniającej')
  await t.code()
  await waitTitle(t, 'Katalog')
  const text = () => t.page.locator('body').innerText()
  const now = () => t.page.locator('.st-now').innerText()
  ok((await now()).startsWith('Krok 1 z 4 · Produkt'), 'pasek kroków na katalogu: ' + (await now()))
  const pump = '.card-btn:has-text("Pompa odśrodkowa")'
  ok((await t.page.locator(pump).innerText()).includes('sBoM v4 · 12.11.2026'), 'wersja i data sBoM na karcie')
  ok(await t.page.locator('.actbar .primary').isDisabled(), '„Dalej: części” aktywne bez wybranego produktu')
  await t.page.click(pump)
  await t.page.waitForSelector('.viewer[data-ready=tak] canvas')
  ok((await now()).startsWith('Krok 2 z 4 · Części'), 'pasek kroków po kliknięciu karty: ' + (await now()))
  ok((await text()).includes('Kliknij lub dotknij części, aby dodać ją do zapytania'), 'podpowiedź pod modelem')
  const next = t.page.locator('.actbar .primary')
  ok((await next.innerText()) === 'Dalej: zapytanie' && (await next.isDisabled()) && (await next.getAttribute('title')) === 'Najpierw zaznacz co najmniej jedną część', 'przycisk „Dalej: zapytanie” bez zaznaczenia')
  ok((await t.page.locator('.prow').count()) === 6, 'lista części zamiennych pompy: ' + (await t.page.locator('.prow').count()))
  ok(!(await text()).includes('Rama fundamentowa'), 'element, który nie jest częścią zamienną, jest na liście')
  await snap(t, '7-czesci-komputer')

  // Rozsunięcie i powrót.
  await t.page.click('.model-head .secondary')
  ok((await t.page.locator('.model-head .secondary').innerText()) === 'Złóż model', 'napis przycisku po rozsunięciu')
  await t.page.click('.model-head .secondary')
  await t.page.waitForTimeout(900)

  // Kliknięcie korpusu na modelu.
  const point = await t.page.evaluate((id) => window.__viewer.screenPoint(id), partId('HT-50-160', 'casing'))
  await t.page.mouse.click(point.x, point.y)
  await t.page.waitForSelector('.sb-main')
  ok((await t.page.locator('.sb-txt').innerText()).includes('Korpus spiralny DN65/DN50'), 'pasek po kliknięciu modelu: ' + (await t.page.locator('.sb-txt').innerText()))
  ok((await t.page.locator('.st-count').innerText()).replace(/\s+/g, ' ') === 'Zaznaczone: 1', 'licznik po kliknięciu modelu')
  await t.page.click('.sb-acts button:has-text("Cofnij")')
  ok((await t.page.locator('.st-count').innerText()).replace(/\s+/g, ' ') === 'Zaznaczone: 0', 'licznik po „Cofnij”')

  // Wirnik z listy: komplet 4 pozycji, razem ok. 1099,40 zł (SPEC, US4).
  await t.page.click('.prow:has-text("Wirnik")')
  // Kwoty mają twardą spację przed „zł”, więc porównania idą po zamianie odstępów na zwykłe spacje.
  const flat = (s) => s.replace(/\s+/g, ' ')
  const bar = async () => flat(await t.page.locator('.selbar').innerText())
  ok((await bar()).includes('Wirnik Ø160, brąz') && (await bar()).includes('HT-50-02') && (await bar()).includes('ok. 690,00 zł') && (await bar()).includes('+ 4 poz. kompletu'), 'pasek wirnika: ' + (await bar()))
  ok((await t.page.locator('.prow[aria-pressed=true]').count()) === 1, 'zaznaczenie na liście')
  await t.page.click('.sb-acts button:has-text("Komplet")')
  ok((await t.page.locator('.sb-list li').count()) === 4, 'pozycje kompletu wirnika')
  ok((await bar()).includes('Część z kompletem: ok. 1099,40 zł'), 'suma części z kompletem: ' + (await bar()))
  // Zrzut do dokumentów i prezentacji: rozsunięty model z zaznaczonym wirnikiem i otwartym kompletem.
  if (process.env.SHOTS) {
    await t.page.click('.model-head .secondary')
    await t.page.waitForTimeout(1200)
    // Przybliżenie kółkiem myszy, żeby części były widoczne na zrzucie; po zrzucie widok wraca.
    const box = await t.page.locator('.viewer canvas').boundingBox()
    await t.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    const steps = Number(process.env.SHOT_ZOOM ?? 18)
    for (let i = 0; i < steps; i++) await t.page.mouse.wheel(0, -120)
    await t.page.waitForTimeout(600)
    await snap(t, '7b-czesci-zaznaczony-wirnik')
    for (let i = 0; i < steps; i++) await t.page.mouse.wheel(0, 120)
    await t.page.waitForTimeout(600)
    await t.page.click('.model-head .secondary')
    await t.page.waitForTimeout(900)
  }
  const info = async () => flat(await t.page.locator('.act-info').innerText())
  ok((await info()).includes('Zaznaczone: 1 · indeksy: 5 szacunkowo netto ok. 1099,40 zł · ceny poglądowe'), 'pasek akcji: ' + (await info()))
  ok(!(await next.isDisabled()) && !(await next.getAttribute('title')), 'przycisk „Dalej: zapytanie” po zaznaczeniu')

  // Uszczelnienie zaznaczone osobno nie liczy się drugi raz w komplecie wirnika.
  await t.page.click('.prow:has-text("Uszczelnienie mechaniczne")')
  await t.page.click('.tab-sel')
  ok((await t.page.locator('.tab-sel').innerText()) === 'Zaznaczone (2)', 'licznik na zakładce: ' + (await t.page.locator('.tab-sel').innerText()))
  ok((await t.page.locator('.sel-list li').count()) === 2, 'lista „Zaznaczone”')
  // 690 + 11 + 3,60 + 9,80 (wirnik bez uszczelnienia) + 385 + 9,80 + 11 + 29 (uszczelnienie z kompletem) = 1149,20
  ok((await info()).includes('Zaznaczone: 2') && (await info()).includes('ok. 1149,20 zł'), 'suma po zaznaczeniu uszczelnienia osobno: ' + (await info()))
  await t.page.click('.sel-list li:has-text("Uszczelnienie") button')
  ok((await info()).includes('ok. 1099,40 zł'), 'suma po usunięciu uszczelnienia: ' + (await info()))

  // Powrót do katalogu i z powrotem: zaznaczenie zostaje.
  await t.page.click('.actbar .secondary')
  await waitTitle(t, 'Katalog')
  ok((await text()).includes('otwarty: Pompa odśrodkowa HT 50-160'), 'pasek akcji na katalogu po otwarciu produktu')
  await t.page.click('.actbar .primary')
  await t.page.waitForSelector('.viewer[data-ready=tak] canvas')
  ok((await t.page.locator('.st-count').innerText()).replace(/\s+/g, ' ') === 'Zaznaczone: 1', 'zaznaczenie po powrocie')
  ok(t.rest().every((c) => c.aal === 'aal2'), 'zapytanie o dane bez drugiego składnika')
  ok(t.rest().filter((c) => c.path === '/rest/v1/parts').length === 1, 'model pobrany więcej niż raz')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('klient na telefonie: zakładki Model, Lista części, Zaznaczone', async () => {
  const t = await open()
  await waitTitle(t, 'Zaloguj się')
  await t.signIn('klient@partpark.example')
  await waitTitle(t, 'Wpisz kod z aplikacji uwierzytelniającej')
  await t.code()
  await waitTitle(t, 'Katalog')
  await t.page.click('.card-btn:has-text("Pompa odśrodkowa")')
  await t.page.waitForSelector('.viewer[data-ready=tak] canvas')
  const tabs = await t.page.locator('.tab:visible').allInnerTexts()
  ok(tabs.join('|') === 'Model|Lista części|Zaznaczone (0)', 'zakładki na telefonie: ' + tabs.join('|'))
  ok((await t.page.locator('.viewer').isVisible()) && !(await t.page.locator('.side').isVisible()), 'na zakładce „Model” widać listę albo nie widać modelu')
  await t.page.click('.tab-list')
  ok(!(await t.page.locator('.viewer').isVisible()) && (await t.page.locator('.prow').first().isVisible()), 'zakładka „Lista części”')
  await t.page.click('.prow:has-text("Wirnik")')
  ok((await t.page.locator('.tab-sel').innerText()) === 'Zaznaczone (1)', 'licznik zakładki po zaznaczeniu')
  await t.page.click('.tab-model')
  await t.page.waitForSelector('.sb-main')
  ok((await t.page.locator('.selbar').innerText()).includes('Wirnik Ø160, brąz'), 'pasek pod modelem po zaznaczeniu z listy')
  await snap(t, '8-czesci-telefon')
  const fits = await t.page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth)
  ok(fits, 'ekran „Części” nie mieści się w oknie telefonu')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

// Wspólne kroki ścieżki zapytania.
const flat = (s) => s.replace(/\s+/g, ' ').trim()
// `prep` zmienia atrapę przed logowaniem, np. włącza wysyłkę e-mailem (ekran sprawdza ją po zalogowaniu).
async function asClient(viewport, prep) {
  const t = await open('/', viewport ? { viewport } : {})
  prep?.(t.db)
  await waitTitle(t, 'Zaloguj się')
  await t.signIn('klient@partpark.example')
  await waitTitle(t, 'Wpisz kod z aplikacji uwierzytelniającej')
  await t.code()
  await waitTitle(t, 'Katalog')
  return t
}
async function pick(t, product, part) {
  if (!(await t.page.locator('h1', { hasText: 'Katalog' }).count())) {
    await t.page.click('.actbar .secondary:has-text("Produkt")')
    await waitTitle(t, 'Katalog')
  }
  await t.page.click(`.card-btn:has-text("${product}")`)
  await t.page.waitForSelector('.viewer[data-ready=tak] canvas')
  if (await t.page.locator('.tab-list').isVisible()) await t.page.click('.tab-list')
  await t.page.click(`.prow:has-text("${part}")`)
}
async function toRfq(t) {
  await t.page.click('.actbar .primary')
  await waitTitle(t, 'Zapytanie ofertowe')
  // Główna akcja czeka na adresy producentów.
  await t.page.waitForFunction(() => !document.querySelector('.actbar .primary')?.disabled)
}
// Tekst pliku PDF przez pdftotext (pakiet poppler). Gdy programu nie ma, ten jeden test jest pomijany.
function pdfText(bytes) {
  try {
    return execFileSync('pdftotext', ['-layout', '-', '-'], { input: Buffer.from(bytes) }).toString('utf8')
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
}

await scenario('klient na komputerze: zapytanie ofertowe, potwierdzenie, pliki PDF, XML i ZIP', async () => {
  const t = await asClient({ width: 1280, height: 800 })
  const now = async () => flat(await t.page.locator('.st-now').innerText())
  const step = (name) => t.page.locator('.st', { hasText: name })
  ok((await step('Zapytanie').isDisabled()) && (await step('Potwierdzenie').isDisabled()), 'kroki 3 i 4 dostępne bez zaznaczenia')
  await pick(t, 'Pompa odśrodkowa', 'Wirnik')
  ok(!(await step('Zapytanie').isDisabled()) && (await step('Potwierdzenie').isDisabled()), 'krok 3 po zaznaczeniu albo krok 4 przed utworzeniem zapytania')

  // US5 K1: pozycje, suma, zastrzeżenie. Kwoty mają dopisek „ok.” albo stoją pod nazwą „Szacunkowo netto” (US4 K3).
  await toRfq(t)
  ok((await now()).startsWith('Krok 3 z 4 · Zapytanie'), 'pasek kroków: ' + (await now()))
  ok((await t.page.locator('.ord-part').count()) === 1 && (await t.page.locator('.ord-kit').count()) === 4, 'pozycje: ' + (await t.page.locator('.ord-part, .ord-kit').count()))
  ok(flat(await t.page.locator('.ord-pr').innerText()) === 'Producent D · zapytanie trafi na part.park@proton.me', 'wiersz producenta: ' + flat(await t.page.locator('.ord-pr').innerText()))
  ok(flat(await t.page.locator('.ord-prod').innerText()) === 'Pompa odśrodkowa HT 50-160 HT-50-160 · sBoM v4', 'wiersz produktu: ' + flat(await t.page.locator('.ord-prod').innerText()))
  ok(flat(await t.page.locator('.grand').innerText()) === 'Szacunkowo netto 1099,40 zł', 'suma: ' + flat(await t.page.locator('.grand').innerText()))
  ok(flat(await t.page.locator('.ord-count').innerText()) === '5 indeksów · 1 zapytanie · bez VAT i dostawy', 'liczniki: ' + flat(await t.page.locator('.ord-count').innerText()))
  ok((await t.page.locator('.price-notice').innerText()).startsWith('i\nCeny są poglądowe i nie stanowią oferty handlowej.') || (await t.page.locator('.price-notice').innerText()).includes('Ceny są poglądowe i nie stanowią oferty handlowej.'), 'zastrzeżenie cenowe')
  const vals = await t.page.locator('.ord-val').allInnerTexts()
  ok(vals.length === 5 && vals.every((v) => v.startsWith('ok. ')), 'kwoty bez „ok.”: ' + vals.join(' | '))
  ok((await t.page.locator('.ord-sums').count()) === 0, 'sumy producentów przy jednym producencie')
  ok(flat(await t.page.locator('.act-info').innerText()) === 'Szacunkowo netto ok. 1099,40 zł 5 indeksów · 1 zapytanie · ceny poglądowe, to nie oferta', 'pasek akcji: ' + flat(await t.page.locator('.act-info').innerText()))
  ok((await t.page.locator('.actbar .primary').innerText()) === 'Utwórz zapytanie ofertowe', 'nazwa głównej akcji')

  // US5 K3: dane domyślne z profilu klienta.
  const value = (id) => t.page.inputValue('#f-' + id)
  const defaults = [await value('company'), await value('person'), await value('nip'), await value('phone'), await value('email'), await value('site')]
  ok(defaults.join('|') === Object.values(COMPANY).join('|'), 'dane domyślne: ' + defaults.join('|'))
  await snap(t, '23-zapytanie')

  // US5 K4: puste pole wymagane zatrzymuje na kroku 3, fokus trafia na to pole.
  await t.page.fill('#f-nip', '')
  await t.page.click('.actbar .primary')
  ok((await t.alert()).includes('Uzupełnij pola: NIP.'), 'komunikat: ' + (await t.alert()))
  ok((await now()).startsWith('Krok 3 z 4'), 'po błędzie: ' + (await now()))
  const focused = await t.page.waitForFunction(() => document.activeElement?.id === 'f-nip', null, { timeout: 3000 }).then(() => true, () => false)
  ok(focused, 'fokus po błędzie')
  ok((await t.page.getAttribute('#f-nip', 'aria-invalid')) === 'true', 'pole NIP nie jest oznaczone jako błędne')
  await t.page.fill('#f-nip', '0000000000')
  ok((await t.page.getAttribute('#f-nip', 'aria-invalid')) === null, 'oznaczenie błędu zostaje po wpisaniu wartości')
  await t.page.fill('#f-email', 'serwis-bez-domeny')
  await t.page.click('.actbar .primary')
  ok((await t.alert()).includes('Wpisz poprawny adres e-mail.'), 'komunikat o adresie e-mail: ' + (await t.alert()))
  await t.page.fill('#f-email', COMPANY.contact_email)
  // Zmiana dla tego jednego zapytania.
  await t.page.fill('#f-site', 'Hala 3, zakład testowy')
  await t.page.click('.more summary')
  await t.page.fill('#f-serial', 'SN-TEST-01')
  await t.page.click('label.check')

  // US6 K1 (bez wysyłki): potwierdzenie z numerem i adresem BOK.
  await t.page.click('.actbar .primary')
  await t.page.waitForSelector('.done')
  ok((await now()).startsWith('Krok 4 z 4 · Potwierdzenie'), 'pasek kroków: ' + (await now()))
  const no = await t.page.locator('.done-meta code').first().innerText()
  ok(/^RFQ-\d{8}-\d{4}-1$/.test(no), 'numer zapytania: ' + no)
  ok(flat(await t.page.locator('h1').innerText()) === `Zapytanie ${no} utworzone, jeszcze nie wysłane`, 'tytuł: ' + flat(await t.page.locator('h1').innerText()))
  ok((await t.page.locator('.done-head p').innerText()).includes('Wysyłka e-mailem z aplikacji jest wyłączona'), 'zdanie o wysyłce')
  ok((await t.page.locator('.okmark.idle').count()) === 1, 'koperta zamiast „ptaszka”, bo nic nie wyszło')
  const send = t.page.locator('.done-dl .send-btn')
  ok((await send.innerText()) === 'Wyślij' && (await send.isDisabled()) && (await send.getAttribute('aria-describedby')) === 'done-mail-off', 'nieaktywny „Wyślij” na potwierdzeniu')
  ok(flat(await t.page.locator('.done-meta').innerText()).startsWith('Do: part.park@proton.me · nie wysłane · numer: ' + no), 'wiersz „Do”: ' + flat(await t.page.locator('.done-meta').innerText()))
  ok((await t.page.locator('.done [role=alert]').count()) === 0, 'ostrzeżenie o braku adresu BOK')

  // US6 K2: podgląd PDF i XML z tymi samymi pozycjami i sumą.
  ok((await t.page.locator('.sheet tbody tr').count()) === 5, 'wiersze w podglądzie PDF')
  ok(flat(await t.page.locator('.sheet-sum').innerText()) === 'Szacunkowa wartość netto: 1099,40 zł', 'suma w podglądzie PDF')
  const sheet = await t.page.locator('.sheet').innerText()
  ok(sheet.includes('Dostawa: Hala 3, zakład testowy') && sheet.includes('Nr seryjny: SN-TEST-01') && sheet.includes('z wyceną wymiany przez serwis'), 'dane zamawiającego w podglądzie PDF')
  await snap(t, '24-potwierdzenie')
  await t.page.click('.done-bar .seg-btns button:has-text("XML")')
  const xml = await t.page.locator('.xml').innerText()
  ok((xml.match(/<Line /g) ?? []).length === 5 && xml.includes('<IndicativeNetTotal>1099.40</IndicativeNetTotal>'), 'XML: pozycje albo suma')
  ok(xml.includes(`<RfqNumber>${no}</RfqNumber>`) && xml.includes('<CustomerServiceEmail>part.park@proton.me</CustomerServiceEmail>') && xml.includes('<DeliveryAddress>Hala 3, zakład testowy</DeliveryAddress>'), 'XML: numer, adres BOK albo adres dostawy')
  ok(xml.includes('<Line number="2" type="kit" parentLine="1" required="true">') && xml.includes('nodeId="imp"/>') && xml.includes('nodeId="mseal"/>'), 'XML: komplet albo element modelu')

  // US6 K3: ZIP z XML i PDF, nazwa z numerem zapytania. PDF z polskimi znakami.
  const download = async (label) => {
    const [d] = await Promise.all([t.page.waitForEvent('download'), t.page.click(`.done-dl button:has-text("${label}")`)])
    return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) }
  }
  const zip = await download('Pobierz ZIP')
  ok(zip.name === no + '.zip', 'nazwa ZIP: ' + zip.name)
  const files = unzipSync(new Uint8Array(zip.bytes))
  ok(Object.keys(files).sort().join('|') === `${no}.pdf|${no}.xml`, 'pliki w ZIP: ' + Object.keys(files).join('|'))
  ok(strFromU8(files[no + '.xml']).trim() === xml.trim(), 'XML w ZIP różni się od podglądu')
  const pdf = files[no + '.pdf']
  ok(strFromU8(pdf.subarray(0, 5)) === '%PDF-', 'plik PDF')
  const text = pdfText(pdf)
  if (process.env.PDF_DUMP) writeFileSync(process.env.PDF_DUMP, pdf)
  if (text === null) console.log('  (pominięto: brak programu pdftotext)')
  else {
    const one = flat(text)
    for (const want of ['Zapytanie ofertowe', no, 'Wirnik Ø160, brąz', 'Uszczelnienie mechaniczne Ø32 SiC/SiC/EPDM', 'Nakrętka wirnika M12 (komplet do poz. 1)', 'Dostawa: Hala 3, zakład testowy', 'part.park@proton.me', 'Szacunkowa wartość netto: 1099,40 zł', 'Ceny są poglądowe i nie stanowią oferty handlowej.'])
      ok(one.includes(want), 'w tekście PDF brakuje: ' + want)
  }
  ok((await download('Pobierz PDF')).name === no + '.pdf', 'nazwa PDF')
  const x = await download('Pobierz XML')
  ok(x.name === no + '.xml' && x.bytes.toString('utf8').trim() === xml.trim(), 'plik XML')

  // Powrót do kroku 3: dane zostają. Zmiana danych unieważnia potwierdzenie.
  await t.page.click('.actbar .secondary:has-text("Zapytanie")')
  await waitTitle(t, 'Zapytanie ofertowe')
  ok((await value('site')) === 'Hala 3, zakład testowy', 'dane po powrocie do kroku 3')
  ok(!(await step('Potwierdzenie').isDisabled()), 'potwierdzenie niedostępne po powrocie bez zmian')
  await t.page.fill('#f-phone', '000 000 001')
  ok(await step('Potwierdzenie').isDisabled(), 'zmiana danych nie unieważnia potwierdzenia')
  await t.page.click('.actbar .primary')
  await t.page.waitForSelector('.done')
  ok((await t.page.locator('.done-meta code').first().innerText()) !== '', 'nowy numer zapytania')

  // „Nowe zapytanie”: pusty licznik, a formularz znów ma dane domyślne (US5 K3).
  await t.page.click('.actbar .secondary:has-text("Nowe zapytanie")')
  await waitTitle(t, 'Katalog')
  ok(flat(await t.page.locator('.st-count').innerText()) === 'Zaznaczone: 0', 'licznik po „Nowe zapytanie”')
  ok(await step('Potwierdzenie').isDisabled(), 'potwierdzenie dostępne po „Nowe zapytanie”')
  await pick(t, 'Pompa odśrodkowa', 'Wirnik')
  await toRfq(t)
  ok((await value('site')) === COMPANY.delivery_address && (await value('phone')) === COMPANY.phone, 'nowy formularz bez danych domyślnych: ' + (await value('site')))
  ok(t.rest().every((c) => c.aal === 'aal2'), 'zapytanie o dane bez drugiego składnika')
  ok(t.rest().filter((c) => c.path === '/rest/v1/producers').length === 1, 'adresy producentów pobrane więcej niż raz')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('klient: części dwóch producentów to dwa zapytania, także gdy adres BOK jest wspólny', async () => {
  const t = await asClient({ width: 1280, height: 800 })
  await pick(t, 'Wózek paletowy', 'Dyszel z uchwytem')
  await pick(t, 'Pompa odśrodkowa', 'Wirnik')
  await toRfq(t)
  const heads = (await t.page.locator('.ord-pr').allInnerTexts()).map(flat)
  ok(heads.length === 2 && heads[0].includes('Producent B') && heads[0].includes('part.park@proton.me') && heads[1].includes('Producent D') && heads[1].includes('part.park@proton.me'), 'grupy producentów: ' + heads.join(' / '))
  const sums = (await t.page.locator('.ord-sums div').allInnerTexts()).map(flat)
  ok(sums.length === 2 && sums.every((x) => x.includes('ok. ')), 'sumy producentów: ' + sums.join(' / '))
  ok(flat(await t.page.locator('.ord-count').innerText()).includes('2 zapytania'), 'liczba zapytań: ' + flat(await t.page.locator('.ord-count').innerText()))
  await t.page.click('.actbar .primary')
  await t.page.waitForSelector('.done')
  ok(flat(await t.page.locator('h1').innerText()) === 'Utworzono 2 zapytania, jeszcze nie wysłane', 'tytuł: ' + flat(await t.page.locator('h1').innerText()))
  const tabs = t.page.locator('.done > .seg-btns button')
  ok((await tabs.allInnerTexts()).join('|') === 'Producent B|Producent D', 'zakładki producentów: ' + (await tabs.allInnerTexts()).join('|'))
  const meta = async () => flat(await t.page.locator('.done-meta').innerText())
  const first = await meta()
  ok(/^Do: part\.park@proton\.me · nie wysłane · numer: RFQ-\d{8}-\d{4}-1/.test(first), 'pierwsze zapytanie: ' + first)
  await tabs.nth(1).click()
  const second = await meta()
  ok(/^Do: part\.park@proton\.me · nie wysłane · numer: RFQ-\d{8}-\d{4}-2/.test(second), 'drugie zapytanie: ' + second)
  ok(first.split(' · ')[1].slice(0, -2) === second.split(' · ')[1].slice(0, -2), 'numery zapytań z jednego utworzenia mają różny rdzeń')
  ok((await t.page.locator('.sheet tbody tr').count()) === 5, 'podgląd drugiego zapytania: pozycje pompy')
  await snap(t, '25-potwierdzenie-dwa-zapytania')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('klient: wysyłka e-mailem do BOK, odpowiedź na e-mail klienta i do PartPark', async () => {
  const t = await asClient({ width: 1280, height: 800 }, (db) => (db.mail = true))
  await pick(t, 'Pompa odśrodkowa', 'Wirnik')
  await toRfq(t)
  const primary = t.page.locator('.actbar .primary')
  ok((await primary.innerText()) === 'Wyślij zapytanie ofertowe', 'główna akcja przy włączonej wysyłce: ' + (await primary.innerText()))
  await primary.click()
  await t.page.waitForSelector('.done')
  const title = flat(await t.page.locator('h1').innerText())
  ok(/^Zapytanie RFQ-\d{8}-0042-1 wysłane$/.test(title), 'tytuł: ' + title)
  const no = title.split(' ')[1]
  const lead = flat(await t.page.locator('.done-head p').innerText())
  ok(lead.includes('wyszła na adres biura obsługi klienta') && lead.includes('Odpowiedź biura trafi na adres serwis@firma.example i do PartPark'), 'opis po wysłaniu: ' + lead)
  const meta = flat(await t.page.locator('.done-meta').innerText())
  ok(meta.startsWith(`Do: part.park@proton.me · wysłane e-mailem · numer: ${no}`), 'wiersz „Do”: ' + meta)
  ok((await t.page.locator('.done-dl .send-btn').count()) === 0, 'po wysłaniu nie ma przycisku „Wyślij”')
  ok((await t.page.locator('.done [role=alert]').count()) === 0 && (await t.page.locator('.okmark.warn').count()) === 0, 'komunikat błędu po wysłaniu')
  const [mail] = t.db.mails
  ok(t.db.mails.length === 1 && mail.to === 'part.park@proton.me' && mail.number === no && mail.replyTo === 'serwis@firma.example', 'wiadomość: ' + JSON.stringify({ ...mail, xml: undefined, pdf: undefined }))
  ok(mail.xml.includes(`<RfqNumber>${no}</RfqNumber>`) && mail.xml.includes('<CustomerServiceEmail>part.park@proton.me</CustomerServiceEmail>'), 'plik XML w wiadomości')
  ok(mail.pdf.subarray(0, 5).toString() === '%PDF-', 'plik PDF w wiadomości')
  const text = pdfText(mail.pdf)
  ok(text === null || text.includes(no), 'numer zapytania w pliku PDF z wiadomości')
  ok(t.rest().every((c) => c.aal === 'aal2'), 'zapytanie o dane bez drugiego składnika')
  await snap(t, '29-wyslane')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('klient: odrzucona wiadomość (US6 K4), pobranie plików i limit 20 zapytań na dobę', async () => {
  // Tryb testowy usługi pocztowej wysyła tylko na skrzynkę platformy, więc inny adres BOK kończy się odrzuceniem.
  const t = await asClient({ width: 1280, height: 800 }, (db) => {
    db.mail = true
    db.bok['pr-b'] = 'bok@producent-b.example'
  })
  await pick(t, 'Wózek paletowy', 'Dyszel z uchwytem')
  await pick(t, 'Pompa odśrodkowa', 'Wirnik')
  await toRfq(t)
  await t.page.click('.actbar .primary')
  await t.page.waitForSelector('.done')
  ok(flat(await t.page.locator('h1').innerText()) === 'Wysłano 1 z 2 zapytań', 'tytuł: ' + flat(await t.page.locator('h1').innerText()))
  const alerts = (await t.page.locator('.done [role=alert]').allInnerTexts()).map(flat)
  ok(
    alerts.length === 1 &&
      alerts[0].includes('Producent B: zapytanie nie zostało wysłane. Skontaktuj się z biurem obsługi klienta i wyślij zapytanie ofertowe na adres bok@producent-b.example'),
    'informacja o odrzuceniu: ' + alerts.join(' / '),
  )
  ok((await t.page.locator('.okmark.warn').count()) === 1, 'znak ostrzeżenia w nagłówku')
  const meta = async () => flat(await t.page.locator('.done-meta').innerText())
  const first = await meta()
  ok(first.startsWith('Do: bok@producent-b.example · wysyłka nieudana · numer: '), 'zapytanie do Producenta B: ' + first)
  const noB = first.match(/numer: (RFQ-\S+)/)[1]
  const [zip] = await Promise.all([t.page.waitForEvent('download'), t.page.click('.done-dl button:has-text("Pobierz ZIP")')])
  ok(zip.suggestedFilename() === `${noB}.zip`, 'plik ZIP odrzuconego zapytania: ' + zip.suggestedFilename())
  const again = t.page.locator('.done-dl .send-btn')
  ok((await again.innerText()) === 'Wyślij ponownie' && (await again.isEnabled()) && (await again.getAttribute('class')).includes('primary'), '„Wyślij ponownie” po odrzuceniu')
  await snap(t, '30-odrzucone')
  await t.page.locator('.done > .seg-btns button', { hasText: 'Producent D' }).click()
  ok((await meta()).startsWith('Do: part.park@proton.me · wysłane e-mailem · numer: '), 'zapytanie do Producenta D: ' + (await meta()))
  ok(t.db.mails.length === 1 && t.db.mails[0].to === 'part.park@proton.me', 'wysłane wiadomości: ' + t.db.mails.length)
  // Producent poprawił adres BOK: ponowna wysyłka z potwierdzenia idzie na nowy adres.
  t.db.bok['pr-b'] = 'part.park@proton.me'
  await t.page.locator('.done > .seg-btns button', { hasText: 'Producent B' }).click()
  await t.page.click('.done-dl .send-btn')
  await t.page.waitForFunction(() => document.querySelector('.done h1')?.textContent === 'Wysłano 2 zapytania')
  ok((await meta()).startsWith('Do: part.park@proton.me · wysłane e-mailem · numer: ' + noB), 'po ponownej wysyłce: ' + (await meta()))
  ok(t.db.mails.length === 2 && t.db.mails[1].number === noB && (await t.page.locator('.done [role=alert]').count()) === 0, 'ponowna wysyłka z potwierdzenia')

  // Limit: konto wysłało już 19 zapytań z innych sesji, a to zapytanie ma dwóch producentów.
  t.db.usedToday = 17
  await t.page.click('.actbar .secondary')
  await waitTitle(t, 'Zapytanie ofertowe')
  await t.page.click('.actbar .primary')
  await t.page.waitForSelector('#rfq-error')
  ok(flat(await t.page.locator('#rfq-error').innerText()).includes('Limit 20 zapytań na dobę jest wyczerpany'), 'komunikat o limicie: ' + (await t.page.locator('#rfq-error').innerText()))
  ok(flat(await t.page.locator('h1').first().innerText()) === 'Zapytanie ofertowe', 'po limicie klient zostaje na kroku 3')
  ok(t.db.mails.length === 2, 'wiadomość po wyczerpaniu limitu')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

// Zapytanie w bazie, jak po utworzeniu przez klienta: treść z pozycjami i danymi firmy.
const savedRfq = (no, producer, user, company, extra = {}) => ({
  rfq_number: no,
  user_id: user,
  producer_id: producer,
  bok_email: 'part.park@proton.me',
  status: 'utworzone',
  offer_status: null,
  offer_status_at: null,
  created_at: '2026-12-08T19:00:00Z',
  content: {
    date: '2026-12-08T19:00:00Z',
    form: { company, person: 'Kierownik utrzymania ruchu', nip: '0000000000', phone: '000 000 000', email: 'serwis@firma.example', site: 'Hala 1, zakład testowy', serial: '', urgent: false, install: false, notes: '' },
    lines: [{ n: 1, type: 'part', parent: null, required: true, code: 'PT-25-07', name: 'Dyszel z uchwytem', qty: 1, price: 540, product: { code: 'PT-2500', name: 'Wózek paletowy ręczny PT 2500', sbomVersion: 2 }, node: null }],
    total: 540,
  },
  ...extra,
})

await scenario('klient: „Wyślij” na liście, „Wyślij ponownie” po odrzuceniu, nowy adres BOK i limit 5 prób', async () => {
  const t = await asClient({ width: 1280, height: 800 }, (db) => {
    db.mail = true
    db.bok['pr-b'] = 'bok@producent-b.example'
    db.rfqSends = [
      savedRfq('RFQ-20261208-0007-1', 'pr-d', 'u-klient', 'Serwis testowy', { created_at: '2026-12-08T19:10:00Z' }),
      savedRfq('RFQ-20261208-0007-2', 'pr-b', 'u-klient', 'Serwis testowy', { created_at: '2026-12-08T19:05:00Z', status: 'odrzucone', send_attempts: 1, bok_email: 'bok@producent-b.example' }),
      savedRfq('RFQ-20261208-0006-1', 'pr-b', 'u-klient', 'Serwis testowy', { status: 'odrzucone', send_attempts: 5, bok_email: 'bok@producent-b.example' }),
    ]
  })
  await t.page.waitForSelector('.card-btn')
  await t.page.click('.st[aria-label="Moje zapytania"]')
  await t.page.waitForSelector('.rfq-item')
  const row = (no) => t.page.locator('.rfq-item', { hasText: no })
  ok((await t.page.locator('#rfq-mail-off').count()) === 0, 'przy włączonej wysyłce nie ma zdania o wyłączonej wysyłce')
  const first = row('RFQ-20261208-0007-1').locator('.rfq-act button')
  ok((await first.innerText()) === 'Wyślij' && (await first.isEnabled()), '„Wyślij” przy niewysłanym zapytaniu')
  ok((await row('RFQ-20261208-0007-2').locator('.rfq-act button').innerText()) === 'Wyślij ponownie', '„Wyślij ponownie” przy odrzuconym')
  ok((await row('RFQ-20261208-0006-1').locator('.rfq-act button').count()) === 0 && flat(await row('RFQ-20261208-0006-1').innerText()).includes('limit 5 prób wyczerpany'), 'po 5 próbach bez przycisku')
  await snap(t, '35-wyslij-z-listy')

  await first.click()
  await row('RFQ-20261208-0007-1').locator('.rfq-note.ok').waitFor()
  ok(flat(await row('RFQ-20261208-0007-1').locator('.rfq-note').innerText()) === 'Wysłano na adres part.park@proton.me.', 'potwierdzenie wysyłki z listy')
  ok(flat(await row('RFQ-20261208-0007-1').innerText()).includes('wysłane e-mailem') && (await row('RFQ-20261208-0007-1').locator('.rfq-act button').count()) === 0, 'po wysyłce stan „wysłane e-mailem” bez przycisku')
  ok(t.db.mails.length === 1 && t.db.mails[0].number === 'RFQ-20261208-0007-1' && t.db.mails[0].xml.includes('<RfqNumber>RFQ-20261208-0007-1</RfqNumber>'), 'wiadomość z plikami odtworzonymi z bazy')

  await row('RFQ-20261208-0007-2').locator('.rfq-act button').click()
  await row('RFQ-20261208-0007-2').locator('.rfq-note [role=alert]').waitFor()
  const fail = flat(await row('RFQ-20261208-0007-2').locator('.rfq-note').innerText())
  ok(fail.includes('Zapytanie nie zostało wysłane. Serwer poczty odrzucił wiadomość.') && fail.includes('bok@producent-b.example'), 'powód nieudanej wysyłki: ' + fail)
  // Producent poprawił adres BOK w sekcji „Poczta”: kolejna próba idzie na nowy adres.
  t.db.bok['pr-b'] = 'part.park@proton.me'
  await row('RFQ-20261208-0007-2').locator('.rfq-act button').click()
  await row('RFQ-20261208-0007-2').locator('.rfq-note.ok').waitFor()
  ok(t.db.mails.length === 2 && t.db.mails[1].to === 'part.park@proton.me' && t.db.rfqSends[1].send_attempts === 3, 'ponowna wysyłka na nowy adres BOK')
  ok(flat(await t.page.locator('.actbar .act-info').innerText()).includes('nie wysłane: 1'), 'licznik niewysłanych: ' + flat(await t.page.locator('.actbar .act-info').innerText()))
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('klient: miniatury w katalogu, znak wodny na modelu i lista „Moje zapytania” ze statusem', async () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg=='
  const t = await asClient(undefined, (db) => {
    db.products.find((p) => p.id === 'p3').thumbnail = PNG
  })
  await t.page.waitForSelector('.card-btn')
  const pump = t.page.locator('.card-btn', { hasText: 'Pompa odśrodkowa' })
  ok((await pump.locator('img.thumb').getAttribute('src')) === PNG, 'miniatura pompy w katalogu')
  ok((await pump.locator('img.thumb').getAttribute('alt')) === 'Model: Pompa odśrodkowa HT 50-160. Wygenerowano przy pomocy AI.', 'opis miniatury')
  ok((await t.page.locator('.card-btn', { hasText: 'Wózek paletowy' }).locator('.thumb-none').count()) === 1, 'karta bez miniatury ma puste pole')
  await pick(t, 'Pompa odśrodkowa', 'Wirnik')
  if (await t.page.locator('.tabs button', { hasText: 'Model' }).isVisible()) await t.page.click('.tabs button:has-text("Model")')
  const mark = t.page.locator('.viewer .ai-mark')
  ok((await mark.innerText()) === 'Wygenerowano przy pomocy AI', 'znak wodny na modelu')
  const box = await mark.boundingBox()
  const view = await t.page.locator('.viewer').boundingBox()
  ok(box && view && view.x + view.width - (box.x + box.width) < 20 && view.y + view.height - (box.y + box.height) < 20, 'znak wodny w prawym dolnym rogu modelu')
  await toRfq(t)
  await t.page.click('.actbar .primary')
  await t.page.waitForSelector('.done')
  const no = flat(await t.page.locator('.done-meta').innerText()).match(/numer: (RFQ-\S+)/)[1]
  ok(t.db.rfqSends.length === 1 && t.db.rfqSends[0].content.lines.length === 5 && t.db.rfqSends[0].content.form.company === 'Serwis testowy', 'zapytanie zapisane w bazie z treścią')

  await t.page.click('.st[aria-label="Moje zapytania"]')
  await waitTitle(t, 'Moje zapytania')
  await t.page.waitForSelector('.rfq-item')
  const row = t.page.locator('.rfq-item', { hasText: no })
  ok((await row.count()) === 1, 'zapytanie na liście')
  const rowText = flat(await row.innerText())
  ok(rowText.includes('Producent D') && rowText.includes('5 pozycji') && rowText.includes('ok. 1099,40 zł'), 'wiersz zapytania: ' + rowText)
  ok(rowText.includes('nie wysłane') && rowText.includes('producent: brak informacji'), 'statusy w wierszu: ' + rowText)
  // Bez wysyłki e-mailem „Wyślij” jest widoczny, ale nieaktywny, a powód stoi nad listą.
  const sendBtn = row.locator('.rfq-act button')
  ok((await sendBtn.innerText()) === 'Wyślij' && (await sendBtn.isDisabled()), 'nieaktywny „Wyślij” bez wysyłki e-mailem')
  ok((await sendBtn.getAttribute('aria-describedby')) === 'rfq-mail-off' && flat(await t.page.locator('#rfq-mail-off').innerText()).startsWith('Wysyłka e-mailem z aplikacji jest wyłączona'), 'powód nieaktywnego przycisku')
  await row.locator('.rfq-row').click()
  ok((await row.locator('.rfq-row').getAttribute('aria-expanded')) === 'true' && (await row.locator('.sheet tbody tr').count()) === 5, 'podgląd zapytania z listy')
  const [xml] = await Promise.all([t.page.waitForEvent('download'), row.locator('.done-dl button', { hasText: 'Pobierz XML' }).click()])
  ok(xml.suggestedFilename() === `${no}.xml`, 'plik XML z listy: ' + xml.suggestedFilename())
  const fits = await t.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
  ok(fits, 'lista zapytań mieści się w szerokości telefonu')
  await snap(t, '33-moje-zapytania-telefon')

  // Producent ustawił status: klient widzi go po ponownym otwarciu listy.
  Object.assign(t.db.rfqSends[0], { offer_status: 'oferta wysłana', offer_status_at: new Date().toISOString() })
  await t.page.click('.actbar .secondary')
  await waitTitle(t, 'Katalog')
  await t.page.click('.st[aria-label="Moje zapytania"]')
  await t.page.waitForSelector('.rfq-item')
  ok(flat(await t.page.locator('.rfq-item').first().innerText()).includes('producent: oferta wysłana'), 'status od producenta na liście klienta')
  ok(t.rest().every((c) => c.aal === 'aal2'), 'zapytanie o dane bez drugiego składnika')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('producent: „Zapytania” w sBoM Studio, status dla klienta; zapytań innych producentów nie widzi', async () => {
  const t = await open('/', { viewport: { width: 1280, height: 800 } })
  t.db.rfqSends.push(
    savedRfq('RFQ-20261208-0007-1', 'pr-b', 'u-klient', 'Serwis testowy'),
    savedRfq('RFQ-20261208-0007-2', 'pr-d', 'u-klient', 'Serwis testowy'),
    savedRfq('RFQ-20261208-0008-1', 'pr-b', 'u-nowy', 'Inny serwis', { status: 'wysłane', created_at: '2026-12-08T19:30:00Z' }),
  )
  await waitTitle(t, 'Zaloguj się')
  await t.signIn('producent@partpark.example')
  await waitTitle(t, 'Wpisz kod z aplikacji uwierzytelniającej')
  await t.code()
  await waitTitle(t, 'sBoM Studio · Repozytorium')
  await t.page.click('.st[aria-label="Zapytania"]')
  await waitTitle(t, 'sBoM Studio · Zapytania')
  await t.page.waitForSelector('.rfq-item')
  const rows = (await t.page.locator('.rfq-item').allInnerTexts()).map(flat)
  ok(rows.length === 2 && rows[0].includes('RFQ-20261208-0008-1') && rows[0].includes('Inny serwis') && rows[0].includes('wysłane e-mailem'), 'lista producenta: ' + rows.join(' / '))
  ok(rows[1].includes('RFQ-20261208-0007-1') && rows[1].includes('Serwis testowy') && !rows.join(' ').includes('0007-2'), 'zapytanie do innego producenta na liście')
  const item = t.page.locator('.rfq-item', { hasText: 'RFQ-20261208-0007-1' })
  await item.locator('.rfq-row').click()
  const save = item.locator('.rfq-status button')
  ok(await save.isDisabled(), '„Zapisz status” bez zmiany')
  await item.locator('.rfq-status select').selectOption('w przygotowaniu')
  await save.click()
  await item.locator('.rfq-status .saved').waitFor()
  ok(t.db.rfqSends.find((x) => x.rfq_number === 'RFQ-20261208-0007-1').offer_status === 'w przygotowaniu', 'status w bazie')
  ok(flat(await item.locator('.rfq-row').innerText()).includes('producent: w przygotowaniu'), 'status w wierszu po zapisie')
  ok((await item.locator('.sheet').count()) === 1 && flat(await item.locator('.sheet').innerText()).includes('Dyszel z uchwytem'), 'podgląd zapytania u producenta')
  const calls = t.db.calls.filter((c) => c.path === '/rest/v1/rpc/set_offer_status')
  ok(calls.length === 1 && calls[0].aal === 'aal2', 'żądanie zmiany statusu: ' + JSON.stringify(calls))
  ok(flat(await t.page.locator('.act-info').innerText()).includes('bez statusu: 1'), 'licznik bez statusu: ' + (await t.page.locator('.act-info').innerText()))
  await snap(t, '34-zapytania-producenta')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('klient na telefonie: zakładki zapytania, producent bez adresu BOK, ekrany mieszczą się w szerokości', async () => {
  const t = await asClient()
  await pick(t, 'Krzesło obrotowe', 'Siłownik gazowy')
  await toRfq(t)
  const tabs = await t.page.locator('.rfq .tab:visible').allInnerTexts()
  ok(tabs.join('|') === 'Pozycje|Dane do zapytania', 'zakładki: ' + tabs.join('|'))
  ok((await t.page.locator('.rfq-items').isVisible()) && !(await t.page.locator('.rfq-form').isVisible()), 'zakładka „Pozycje”')
  ok(flat(await t.page.locator('.ord-pr').innerText()).includes('adres biura obsługi klienta nie jest ustawiony'), 'producent bez adresu BOK: ' + flat(await t.page.locator('.ord-pr').innerText()))
  ok(!(await t.page.locator('.pn-more').isVisible()), 'na telefonie widać dalszą część zastrzeżenia')
  const wide = () => t.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
  ok(await wide(), 'ekran „Zapytanie” szerszy niż telefon')
  await snap(t, '26-zapytanie-telefon')
  // Błąd w formularzu otwiera zakładkę „Dane do zapytania”.
  await t.page.click('.rfq .tab-form')
  await t.page.fill('#f-company', '')
  await t.page.click('.rfq .tab-items')
  await t.page.click('.actbar .primary')
  ok((await t.page.locator('.rfq-form').isVisible()) && (await t.alert()).includes('Uzupełnij pola: Firma.'), 'błąd nie otworzył zakładki „Dane do zapytania”')
  ok(!(await t.page.locator('#rfq-form-title').isVisible()), 'tytuł formularza powtarza nazwę zakładki')
  await snap(t, '27-zapytanie-telefon-dane')
  await t.page.fill('#f-company', 'Serwis testowy')
  await t.page.click('.actbar .primary')
  await t.page.waitForSelector('.done')
  ok((await t.page.locator('.done [role=alert]').innerText()).includes('Producent C: brak adresu biura obsługi klienta'), 'ostrzeżenie o braku adresu BOK')
  ok(flat(await t.page.locator('.done-meta').innerText()).startsWith('Do: adres nie jest ustawiony'), 'wiersz „Do” bez adresu')
  ok(await wide(), 'ekran „Potwierdzenie” szerszy niż telefon')
  await snap(t, '28-potwierdzenie-telefon')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('administrator nadaje role: producent, potem także klient; konto z dwiema rolami wybiera perspektywę w nagłówku', async () => {
  const t = await open('/', { viewport: { width: 1280, height: 800 } })
  const login = async (email, title) => {
    await waitTitle(t, 'Zaloguj się')
    await t.signIn(email)
    await waitTitle(t, 'Wpisz kod z aplikacji uwierzytelniającej')
    await t.code()
    await waitTitle(t, title)
  }
  const logout = () => t.page.click('.hdr .secondary')
  const tiles = async () => (await t.page.locator('.tiles dd').allInnerTexts()).join('/')
  const row = (email) => t.page.locator('.accounts li', { hasText: email })
  const tags = async (r) => (await r.locator('.acc-tags .tag').allInnerTexts()).join('|')
  const target = () => t.db.users.find((x) => x.id === 'u-bezroli')
  const persp = async () => (await t.page.locator('.persp button').allInnerTexts()).join('|')
  const pressed = async () => (await t.page.locator('.persp button[aria-pressed=true]').allInnerTexts()).join('|')

  await login('administrator@partpark.example', 'Administracja platformy')
  await t.page.waitForSelector('.accounts li')
  ok((await t.page.locator('.accounts li').count()) === 6, 'liczba kont na liście: ' + (await t.page.locator('.accounts li').count()))
  ok((await t.page.locator('.persp').count()) === 0, 'konto z jedną rolą ma przełącznik perspektywy')
  // Konto, które czeka na rolę, jest pierwsze; administratorzy na końcu.
  const first = await t.page.locator('.accounts li').first().innerText()
  ok(first.includes('bezroli@partpark.example') && first.includes('Bez roli'), 'pierwszy wiersz: ' + first)
  const own = row('administrator@partpark.example')
  ok((await tags(own)) === 'Administrator platformy', 'pigułki wiersza administratora: ' + (await tags(own)))
  ok((await own.innerText()).includes('To Twoje konto') && (await own.innerText()).includes('Roli administratora nie zmienisz w aplikacji'), 'opis wiersza administratora: ' + (await own.innerText()))
  const r = row('bezroli@')
  const boxes = await r.locator('.acc-roles label').allInnerTexts()
  ok(boxes.join('|') === 'Klient|Producent', 'role do wyboru: ' + boxes.join('|'))
  const klient = r.getByLabel('Klient: konto bezroli@partpark.example')
  const producent = r.getByLabel('Producent: konto bezroli@partpark.example')

  // Producent: najpierw trzeba wskazać producenta.
  const save = r.locator('.acc-save')
  ok(await save.isDisabled(), '„Zapisz” aktywne bez zmiany')
  ok((await r.locator('.acc-prod').count()) === 0, 'lista producentów widoczna przed wyborem roli „Producent”')
  await producent.check()
  ok(await save.isDisabled(), '„Zapisz” aktywne bez wskazanego producenta')
  const producers = await r.locator('.acc-prod select option').allInnerTexts()
  ok(producers.join('|') === 'Wybierz producenta|Producent B|Producent C|Producent D', 'lista producentów: ' + producers.join('|'))
  await r.locator('.acc-prod select').selectOption({ label: 'Producent D' })
  await snap(t, '9-konta-i-role')
  await save.click()
  await r.locator('[role=status]').waitFor()
  await snap(t, '9b-konta-i-role-po-zapisie', true)
  ok((await tags(r)) === 'Producent · Producent D', 'pigułka po zapisie: ' + (await tags(r)))
  ok((await tiles()) === '3/2/1/0', 'kafle po nadaniu roli producenta: ' + (await tiles()))
  ok(target().producer_id === 'pr-d' && target().is_client === false, 'zapis roli producenta nie dotarł do serwera')
  ok(await save.isDisabled(), '„Zapisz” aktywne po zapisie')
  const patch = t.db.calls.filter((c) => c.method === 'PATCH')
  ok(patch.length === 1 && patch[0].path === '/rest/v1/profiles' && patch[0].aal === 'aal2', 'żądanie zmiany roli: ' + JSON.stringify(patch))

  // To konto po zalogowaniu jest producentem D i widzi tylko jego produkt. Jedna rola: bez przełącznika.
  await logout()
  await login('bezroli@partpark.example', 'sBoM Studio · Repozytorium')
  await t.page.waitForSelector('.repo li')
  const asProducer = await t.page.locator('body').innerText()
  ok((await t.page.locator('.repo li').count()) === 1 && asProducer.includes('Pompa odśrodkowa') && !asProducer.includes('Wózek') && !asProducer.includes('Krzesło'), 'ekran nowego producenta: ' + asProducer.slice(0, 200))
  ok((await t.page.locator('.persp').count()) === 0, 'producent z jedną rolą ma przełącznik perspektywy')
  await logout()

  // Odmowa serwera (zero zmienionych wierszy) daje komunikat i nie zmienia pigułek.
  await login('administrator@partpark.example', 'Administracja platformy')
  await t.page.waitForSelector('.accounts li')
  const refuse = (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: '[]' })
      : route.fallback()
  await t.ctx.route(API + '/rest/v1/profiles*', refuse)
  await klient.check()
  ok((await r.locator('.acc-prod').count()) === 1, 'lista producentów zniknęła po dopisaniu roli „Klient”')
  await save.click()
  await r.locator('[role=alert]').waitFor()
  ok((await r.locator('[role=alert]').innerText()).includes('Nie udało się zapisać roli'), 'komunikat po odmowie: ' + (await r.locator('[role=alert]').innerText()))
  await snap(t, '9c-konta-i-role-odmowa')
  ok((await tags(r)) === 'Producent · Producent D' && target().is_client === false, 'rola zmieniona mimo odmowy')
  await t.ctx.unroute(API + '/rest/v1/profiles*', refuse)

  // Druga rola na tym samym koncie: producent D i klient.
  await save.click()
  await r.locator('[role=status]').waitFor()
  ok((await tags(r)) === 'Producent · Producent D|Klient' && (await r.locator('[role=alert]').count()) === 0, 'pigułki po dopisaniu klienta: ' + (await tags(r)))
  ok(target().is_client === true && target().producer_id === 'pr-d', 'zapis dwóch ról: ' + JSON.stringify(profile(target())))
  ok((await tiles()) === '4/2/1/0', 'kafle po dopisaniu klienta: ' + (await tiles()))
  await snap(t, '9d-konta-i-role-dwie-role', true)
  await logout()

  // Konto z dwiema rolami: najpierw sBoM Studio, w nagłówku przełącznik; perspektywa klienta pokazuje cały katalog.
  await login('bezroli@partpark.example', 'sBoM Studio · Repozytorium')
  ok((await persp()) === 'Producent · sBoM Studio|Klient' && (await pressed()) === 'Producent · sBoM Studio', 'przełącznik perspektywy: ' + (await persp()) + ' / ' + (await pressed()))
  await t.page.locator('.persp button', { hasText: 'Klient' }).click()
  await waitTitle(t, 'Katalog')
  await t.page.waitForSelector('.products li')
  ok((await t.page.locator('.products li').count()) === 3 && (await pressed()) === 'Klient', 'perspektywa klienta: ' + (await t.page.locator('.products li').count()) + ' produktów')
  await snap(t, '20-dwie-role-perspektywa-klienta')
  // Wybrana perspektywa zostaje po odświeżeniu strony w tej samej karcie.
  await t.page.reload()
  await waitTitle(t, 'Katalog')
  ok((await pressed()) === 'Klient', 'perspektywa po odświeżeniu: ' + (await pressed()))
  await t.page.locator('.persp button', { hasText: 'Producent' }).click()
  await waitTitle(t, 'sBoM Studio · Repozytorium')
  await t.page.waitForSelector('.repo li')
  ok((await t.page.locator('.repo li').count()) === 1, 'repozytorium po powrocie do perspektywy producenta')
  await logout()

  // Zdjęcie obu ról.
  await login('administrator@partpark.example', 'Administracja platformy')
  await t.page.waitForSelector('.accounts li')
  await klient.uncheck()
  await producent.uncheck()
  await save.click()
  await r.locator('[role=status]').waitFor()
  ok((await tags(r)) === 'Bez roli' && target().is_client === false && target().producer_id === null, 'zdjęcie ról: ' + (await tags(r)))

  // Administrator dopisuje sobie rolę klienta: zostaje administratorem, a w nagłówku od razu pojawia się przełącznik.
  await own.getByLabel('Klient: konto administrator@partpark.example').check()
  await own.locator('.acc-save').click()
  await own.locator('[role=status]').waitFor()
  ok((await tags(own)) === 'Administrator platformy|Klient', 'pigułki administratora z rolą klienta: ' + (await tags(own)))
  const admin = t.db.users.find((x) => x.id === 'u-admin')
  ok(admin.is_administrator === true && admin.is_client === true, 'konto administratora po zapisie: ' + JSON.stringify(profile(admin)))
  await t.page.waitForSelector('.persp')
  ok((await persp()) === 'Administrator|Klient' && (await pressed()) === 'Administrator', 'przełącznik administratora: ' + (await persp()) + ' / ' + (await pressed()))
  await snap(t, '21-administrator-z-rola-klienta')
  await t.page.locator('.persp button', { hasText: 'Klient' }).click()
  await waitTitle(t, 'Katalog')
  await t.page.waitForSelector('.products li')
  ok((await t.page.locator('.products li').count()) === 3, 'katalog administratora w perspektywie klienta')
  await t.page.locator('.persp button', { hasText: 'Administrator' }).click()
  await waitTitle(t, 'Administracja platformy')
  // Aplikacja nie wysyła do bazy niczego poza rolą klienta i producentem.
  const sent = t.db.calls.filter((c) => c.method === 'PATCH')
  ok(sent.length >= 4, 'liczba zapisów ról: ' + sent.length)
  ok(t.rest().every((c) => c.aal === 'aal2'), 'zapytanie o dane bez drugiego składnika')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('administrator na telefonie: lista kont i przełącznik perspektywy mieszczą się w szerokości okna', async () => {
  const t = await open()
  // Konto administratora ma w tym scenariuszu także role klienta i producenta: przełącznik ma trzy pozycje.
  Object.assign(t.db.users.find((x) => x.id === 'u-admin'), { is_client: true, producer_id: 'pr-b' })
  // Producent B ma też szkic bez opublikowanej wersji. Przez rolę administratora konto widzi w bazie wszystkie produkty.
  t.db.products.push({ id: 'p-szkic', producer_id: 'pr-b', code: 'SZKIC-1', name: 'Szkic producenta B', sbom_version: null, sbom_published_on: null, producers: { name: 'Producent B' } })
  t.db.parts['SZKIC-1'] = []
  await waitTitle(t, 'Zaloguj się')
  await t.signIn('administrator@partpark.example')
  await waitTitle(t, 'Wpisz kod z aplikacji uwierzytelniającej')
  await t.code()
  await waitTitle(t, 'Administracja platformy')
  await t.page.waitForSelector('.accounts li')
  const labels = (await t.page.locator('.persp button').allInnerTexts()).join('|')
  ok(labels === 'Administrator|Producent|Klient', 'przełącznik na telefonie: ' + labels)
  const r = t.page.locator('.accounts li', { hasText: 'bezroli@' })
  await r.getByLabel('Producent: konto bezroli@partpark.example').check()
  await r.locator('.acc-prod select').selectOption({ label: 'Producent B' })
  await snap(t, '10-konta-i-role-telefon')
  const size = await t.page.evaluate(() => ({ page: document.documentElement.scrollWidth, window: window.innerWidth }))
  ok(size.page <= size.window, 'ekran administratora przewija się w poziomie: ' + JSON.stringify(size))
  const box = await r.locator('.acc-save').boundingBox()
  ok(box && box.x >= 0 && box.x + box.width <= size.window, '„Zapisz” poza oknem')
  const sw = await t.page.locator('.persp').boundingBox()
  ok(sw && sw.x >= 0 && sw.x + sw.width <= size.window, 'przełącznik perspektywy poza oknem')
  // Każda perspektywa mieści się w oknie telefonu i pokazuje tylko swoje produkty, choć konto widzi w bazie wszystkie:
  // sBoM Studio same modele Producenta B (ze szkicem), katalog klienta same produkty opublikowane (bez szkicu).
  for (const [name, title, list, count] of [['Producent', 'sBoM Studio · Repozytorium', '.repo li', 2], ['Klient', 'Katalog', '.products li', 3]]) {
    await t.page.locator('.persp button', { hasText: name }).click()
    await waitTitle(t, title)
    await t.page.waitForSelector(list)
    ok((await t.page.locator(list).count()) === count, `perspektywa „${name}”: ${await t.page.locator(list).count()} pozycji zamiast ${count}`)
    ok(await t.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `perspektywa „${name}” przewija się w poziomie`)
  }
  await snap(t, '22-przelacznik-telefon')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('producent: przegląd, wersja robocza, blokada publikacji, publikacja; klient widzi nową wersję', async () => {
  const t = await open('/', { viewport: { width: 1280, height: 800 } })
  // Konto producenta w tym scenariuszu należy do Producenta D (pompa), jak w przykładach ze SPEC.
  t.db.users.find((x) => x.id === 'u-producent').producer_id = 'pr-d'
  const login = async (email, title) => {
    await waitTitle(t, 'Zaloguj się')
    await t.signIn(email)
    await waitTitle(t, 'Wpisz kod z aplikacji uwierzytelniającej')
    await t.code()
    await waitTitle(t, title)
  }
  const flat = (x) => x.replace(/\s+/g, ' ')
  const text = async () => flat(await t.page.locator('body').innerText())
  const now = () => t.page.locator('.st-now').innerText()
  const primary = t.page.locator('.actbar .primary')
  const shaft = t.page.locator('.side-list li', { hasText: 'Wał pompy' })
  const shaftId = partId('HT-50-160', 'shaft')

  await login('producent@partpark.example', 'sBoM Studio · Repozytorium')
  await t.page.waitForSelector('.repo li')
  const repo = () => t.page.locator('.repo li')
  ok((await repo().count()) === 1 && flat(await repo().innerText()).includes('Pompa odśrodkowa HT 50-160') && flat(await repo().innerText()).includes('sBoM v4 · 12.11.2026'), 'wiersz repozytorium: ' + flat(await repo().innerText()))
  ok((await repo().getAttribute('data-state')) === 'opublikowany' && flat(await repo().innerText()).includes('części zamienne: 6 z 10'), 'stan i liczba części w repozytorium')
  ok((await primary.isDisabled()) && (await primary.getAttribute('title')) === 'Najpierw otwórz model', '„Dalej: przegląd” aktywne bez otwartego modelu')
  ok(!(await t.page.locator('.st', { hasText: 'Cennik' }).isDisabled()) && (await t.page.locator('.st', { hasText: 'Publikacja' }).isDisabled()), 'kroki paska: Cennik ma być dostępny bez otwartego modelu, Publikacja nie')
  await snap(t, '11-studio-repozytorium')

  await repo().locator('button').click()
  await t.page.waitForSelector('.viewer[data-ready=tak] canvas')
  ok((await now()).startsWith('Krok 2 z 4 · Przegląd'), 'pasek kroków w przeglądzie: ' + (await now()))
  ok((await t.page.locator('.side-list .prow').count()) === 10, 'lista elementów: ' + (await t.page.locator('.side-list .prow').count()))
  ok((await shaft.getAttribute('data-state')) === 'element', 'wał pompy jest już częścią zamienną')

  // Zatwierdzenie bez indeksu: komunikat, element zostaje elementem modelu (SPEC, US8 K2).
  await shaft.locator('.prow').click()
  await shaft.locator('.ed-approve').click()
  ok((await shaft.locator('[role=alert]').innerText()).includes('Najpierw wpisz indeks serwisowy tej części'), 'komunikat o braku indeksu')
  ok((await shaft.getAttribute('data-state')) === 'element', 'element zatwierdzony bez indeksu')

  // Indeks bez ceny: zatwierdzenie przechodzi, ale publikacja jest zablokowana (US9 K3).
  await shaft.locator('input[id^=ed-index]').fill('HT-50-07')
  await shaft.locator('.ed-approve').click()
  await t.page.waitForFunction(() => document.querySelector('.side-list li[data-state=spare] input[id^=ed-index]') !== null)
  ok((await shaft.getAttribute('data-state')) === 'spare' && flat(await shaft.locator('.prow').innerText()).includes('zmiana robocza'), 'wiersz po zatwierdzeniu: ' + flat(await shaft.locator('.prow').innerText()))
  await primary.click()
  await waitTitle(t, 'sBoM Studio · Publikacja')
  const block = flat(await t.page.locator('.alert.block').innerText())
  ok(block.includes('Publikacja jest zablokowana.') && block.includes('Wał pompy') && block.includes('ceny poglądowej'), 'blokada publikacji: ' + block)
  ok((await primary.innerText()) === 'Opublikuj sBoM v5' && (await primary.isDisabled()), 'przycisk publikacji przy blokadzie')
  await snap(t, '12-studio-blokada')

  // Cena i pozycja kompletu.
  await t.page.click('.actbar .secondary')
  await shaft.locator('input[id^=ed-price]').fill('1250,5')
  await shaft.locator('input[id^=ed-price]').blur()
  await shaft.locator('.kit-add').selectOption({ index: 1 })
  ok((await shaft.locator('.kit li').count()) === 1, 'pozycja kompletu wału')
  ok(flat(await shaft.locator('.prow').innerText()).includes('ok. 1250,50 zł') && flat(await shaft.locator('.prow').innerText()).includes('komplet 1'), 'wiersz wału: ' + flat(await shaft.locator('.prow').innerText()))
  await t.page.waitForFunction(() => document.querySelector('.act-info small')?.textContent?.includes('wersja robocza zapisana'))
  const draft = t.db.drafts.p3?.[shaftId]
  ok(draft && draft.is_spare === true && draft.index_code === 'HT-50-07' && draft.price_net === 1250.5 && draft.kit.length === 1, 'wersja robocza na serwerze: ' + JSON.stringify(draft))
  ok(t.db.parts['HT-50-160'].find((x) => x.id === shaftId).is_spare === false, 'katalog klientów zmieniony przed publikacją')
  await snap(t, '13-studio-przeglad')

  // Publikacja.
  await primary.click()
  await waitTitle(t, 'sBoM Studio · Publikacja')
  ok((await t.page.locator('.tiles dd').allInnerTexts()).join('/') === '7/3/1', 'kafle publikacji: ' + (await t.page.locator('.tiles dd').allInnerTexts()).join('/'))
  ok(flat(await t.page.locator('.changes').innerText()).includes('zatwierdzona jako część zamienna') && (await text()).includes('indeks: brak → HT-50-07'), 'lista zmian: ' + flat(await t.page.locator('.changes').innerText()))
  ok(!(await primary.isDisabled()), 'publikacja zablokowana mimo kompletnych danych')
  await primary.click()
  await t.page.waitForSelector('.notice.done')
  ok((await t.page.locator('.notice.done').innerText()) === 'Opublikowano sBoM v5.', 'komunikat po publikacji')
  // Po publikacji przeglądarka tworzy miniaturę do katalogu i zapisuje ją funkcją bazy.
  await t.page.waitForFunction(() => true)
  for (let i = 0; i < 40 && !t.db.products.find((p) => p.id === 'p3').thumbnail; i++) await t.page.waitForTimeout(100)
  const thumb = t.db.products.find((p) => p.id === 'p3').thumbnail ?? ''
  ok(/^data:image\/(webp|jpeg);base64,/.test(thumb) && thumb.length > 2000, 'miniatura po publikacji: ' + thumb.slice(0, 40))
  if (process.env.SHOTS) writeFileSync(join(process.env.SHOTS, '32-miniatura-pompy.' + (thumb.startsWith('data:image/webp') ? 'webp' : 'jpg')), Buffer.from(thumb.split(',')[1] ?? '', 'base64'))
  const published = t.db.parts['HT-50-160'].find((x) => x.id === shaftId)
  ok(published.is_spare && published.price_net === 1250.5 && published.kit.length === 1 && t.db.products.find((x) => x.id === 'p3').sbom_version === 5 && !t.db.drafts.p3, 'stan serwera po publikacji')
  ok((await primary.isDisabled()) && (await primary.getAttribute('title')) === 'Nie ma zmian do opublikowania', 'przycisk po publikacji')
  await snap(t, '14-studio-publikacja')
  await t.page.locator('.st', { hasText: 'Repozytorium' }).click()
  ok(flat(await repo().innerText()).includes('sBoM v5') && (await repo().getAttribute('data-state')) === 'opublikowany' && flat(await repo().innerText()).includes('części zamienne: 7 z 10'), 'repozytorium po publikacji: ' + flat(await repo().innerText()))
  ok(t.rest().every((c) => c.aal === 'aal2'), 'zapytanie o dane bez drugiego składnika')

  // Klient widzi nową wersję i nową część.
  await t.page.click('.hdr .secondary')
  await login('klient@partpark.example', 'Katalog')
  const card = t.page.locator('.card-btn', { hasText: 'Pompa odśrodkowa' })
  ok((await card.innerText()).includes('sBoM v5'), 'karta pompy u klienta: ' + flat(await card.innerText()))
  await card.click()
  await t.page.waitForSelector('.viewer[data-ready=tak] canvas')
  ok((await t.page.locator('.prow').count()) === 7 && (await text()).includes('Wał pompy'), 'lista części klienta po publikacji')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('producent na telefonie: repozytorium, przegląd i cennik mieszczą się w szerokości okna', async () => {
  const t = await open()
  await waitTitle(t, 'Zaloguj się')
  await t.signIn('producent@partpark.example')
  await waitTitle(t, 'Wpisz kod z aplikacji uwierzytelniającej')
  await t.code()
  await waitTitle(t, 'sBoM Studio · Repozytorium')
  await t.page.waitForSelector('.repo li')
  const fits = () => t.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
  ok(await fits(), 'repozytorium przewija się w poziomie')
  await t.page.click('.repo li button')
  await t.page.waitForSelector('.viewer[data-ready=tak] canvas')
  const tabs = await t.page.locator('.tab:visible').allInnerTexts()
  ok(tabs.join('|') === 'Model|Elementy (10)', 'zakładki przeglądu na telefonie: ' + tabs.join('|'))
  await t.page.click('.tab-list')
  await t.page.locator('.side-list .prow').first().click()
  await t.page.waitForSelector('.ed')
  await snap(t, '15-studio-telefon')
  ok(await fits(), 'przegląd z edytorem przewija się w poziomie')
  await t.page.locator('.st', { hasText: '4' }).click()
  await waitTitle(t, 'sBoM Studio · Cennik')
  await t.page.waitForSelector('.prices > li')
  await t.page.locator('.prices > li').first().locator('input').fill('99')
  await t.page.locator('.prices > li').first().locator('button', { hasText: 'Historia' }).click()
  await snap(t, '18-cennik-telefon')
  ok(await fits(), 'cennik przewija się w poziomie')
  await t.page.locator('.st', { hasText: '1' }).first().click()
  await waitTitle(t, 'sBoM Studio · Repozytorium')
  await t.page.locator('.import').scrollIntoViewIfNeeded()
  await snap(t, '19-import-telefon')
  ok(await fits(), 'repozytorium z importem przewija się w poziomie')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('producent: cennik z nową ceną, importem CSV, trendem i historią; klient widzi nową cenę', async () => {
  const t = await open('/', { viewport: { width: 1280, height: 800 } })
  t.db.users.find((x) => x.id === 'u-producent').producer_id = 'pr-d'
  const login = async (email, title) => {
    await waitTitle(t, 'Zaloguj się')
    await t.signIn(email)
    await waitTitle(t, 'Wpisz kod z aplikacji uwierzytelniającej')
    await t.code()
    await waitTitle(t, title)
  }
  const flat = (x) => x.replace(/\s+/g, ' ')
  const row = (code) => t.page.locator(`.prices > li[data-code="${code}"]`)
  const primary = t.page.locator('.actbar .primary')
  const lead = async () => flat(await t.page.locator('.stage .lead').first().innerText())
  const published = (n) => t.page.waitForFunction((v) => document.querySelector('.notice.done')?.textContent === `Opublikowano cennik v${v}.`, n)

  await login('producent@partpark.example', 'sBoM Studio · Repozytorium')
  await t.page.locator('.st', { hasText: 'Cennik' }).click()
  await waitTitle(t, 'sBoM Studio · Cennik')
  await t.page.waitForSelector('.prices > li')
  const expected = 6 + SERVICES.filter((x) => x.producer_id === 'pr-d').length
  ok((await t.page.locator('.prices > li').count()) === expected, `liczba indeksów w cenniku: ${await t.page.locator('.prices > li').count()} zamiast ${expected}`)
  ok((await lead()).includes('Cennik bez wersji') && (await t.page.locator('.tiles').count()) === 0, 'nagłówek cennika przed pierwszą publikacją: ' + (await lead()))
  ok((await primary.innerText()) === 'Opublikuj cennik v1' && (await primary.isDisabled()) && (await primary.getAttribute('title')) === 'Nie ma zmian cen do opublikowania', 'przycisk publikacji bez zmian')

  // Nowa cena wpisana ręcznie; błędna cena blokuje publikację.
  await row('HT-50-02').locator('input').fill('724,5')
  ok(flat(await row('HT-50-02').innerText()).includes('będzie: wzrost +5,0%'), 'zapowiedź zmiany: ' + flat(await row('HT-50-02').innerText()))
  await row('HT-50-03').locator('input').fill('abc')
  ok((await primary.isDisabled()) && (await primary.getAttribute('title')) === 'Popraw błędne ceny', 'publikacja przy błędnej cenie')
  await row('HT-50-03').locator('input').fill('')
  ok(flat(await t.page.locator('.act-info').innerText()).includes('Zmienione ceny: 1') && !(await primary.isDisabled()), 'pasek akcji z jedną zmianą')
  ok(t.db.parts['HT-50-160'].find((x) => x.index_code === 'HT-50-02').price_net === 690, 'cena zmieniona przed publikacją')
  await primary.click()
  await published(1)
  ok((await lead()).includes('Cennik v1 · obowiązuje od 6.12.2026'), 'nagłówek po publikacji: ' + (await lead()))
  ok(flat(await row('HT-50-02').innerText()).includes('ok. 724,50 zł') && flat(await row('HT-50-02').innerText()).includes('wzrost +5,0%'), 'wiersz po publikacji: ' + flat(await row('HT-50-02').innerText()))
  ok((await t.page.locator('.tiles dd').allInnerTexts()).join('/') === `1/${expected - 1}/0`, 'kafle trendu: ' + (await t.page.locator('.tiles dd').allInnerTexts()).join('/'))
  await row('HT-50-02').locator('button', { hasText: 'Historia' }).click()
  ok(flat(await row('HT-50-02').locator('.price-history').innerText()).includes('cennik v1 · 6.12.2026 · ok. 690,00 zł → ok. 724,50 zł'), 'historia indeksu: ' + flat(await row('HT-50-02').locator('.price-history').innerText()))
  await snap(t, '16-cennik')

  // Import CSV: dobre wiersze trafiają do pól, pozostałe na listę do sprawdzenia.
  const csv = 'indeks;nazwa;cena_netto\r\nHT-50-03;Uszczelnienie;370,00\r\nBRAK-1;x;5\r\nHT-50-05;Lozysko;abc\r\n'
  await t.page.locator('.price-tools input[type=file]').setInputFiles({ name: 'cennik.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await t.page.waitForSelector('.alert.block')
  ok((await row('HT-50-03').locator('input').inputValue()) === '370,00', 'cena z pliku CSV w polu')
  const problems = flat(await t.page.locator('.alert.block').innerText())
  ok(problems.includes('wiersz 3: nieznany indeks BRAK-1') && problems.includes('wiersz 4: błędna cena „abc” dla indeksu HT-50-05'), 'lista do sprawdzenia: ' + problems)
  ok((await primary.innerText()) === 'Opublikuj cennik v2' && !(await primary.isDisabled()), 'przycisk publikacji po imporcie CSV')
  await primary.click()
  await published(2)
  ok(flat(await row('HT-50-03').innerText()).includes('spadek −3,9%') && flat(await row('HT-50-02').innerText()).includes('stała'), 'trend po drugiej publikacji: ' + flat(await row('HT-50-03').innerText()))
  ok(t.db.priceLists.length === 2 && t.db.parts['HT-50-160'].find((x) => x.index_code === 'HT-50-03').price_net === 370, 'stan serwera po dwóch publikacjach')
  const [download] = await Promise.all([t.page.waitForEvent('download'), t.page.click('button:has-text("Pobierz wzór CSV")')])
  const template = readFileSync(await download.path(), 'utf8')
  ok(download.suggestedFilename() === 'cennik-wzor.csv' && template.includes('indeks;nazwa;cena_netto') && template.includes('HT-50-02;Wirnik Ø160, brąz;724,50'), 'wzór CSV: ' + template.slice(0, 120))
  ok(t.rest().every((c) => c.aal === 'aal2'), 'zapytanie o dane bez drugiego składnika')

  await t.page.click('.hdr .secondary')
  await login('klient@partpark.example', 'Katalog')
  await t.page.click('.card-btn:has-text("Pompa odśrodkowa")')
  await t.page.waitForSelector('.viewer[data-ready=tak] canvas')
  ok(flat(await t.page.locator('.prow', { hasText: 'Wirnik' }).innerText()).includes('ok. 724,50 zł'), 'cena wirnika u klienta: ' + flat(await t.page.locator('.prow', { hasText: 'Wirnik' }).innerText()))
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('producent: nowy produkt z pliku STEP, usunięcie szkicu, publikacja wersji 1; klient widzi nowy produkt', async () => {
  const t = await open('/', { viewport: { width: 1280, height: 800 } })
  const login = async (email, title) => {
    await waitTitle(t, 'Zaloguj się')
    await t.signIn(email)
    await waitTitle(t, 'Wpisz kod z aplikacji uwierzytelniającej')
    await t.code()
    await waitTitle(t, title)
  }
  const flat = (x) => x.replace(/\s+/g, ' ')
  const file = t.page.locator('.import input[type=file]')
  const alert = async () => flat(await t.page.locator('.import [role=alert]').innerText())
  const repo = () => t.page.locator('.repo li')
  const primary = t.page.locator('.actbar .primary')
  const step = join(APP, 'tests', 'fixtures', 'wozek-platformowy.step')
  const imported = async () => {
    await t.page.waitForSelector('.viewer[data-ready=tak] canvas', { timeout: 90000 })
    await t.page.waitForFunction(() => document.querySelector('.st-now')?.textContent?.startsWith('Krok 2 z 4 · Przegląd'))
  }

  await login('producent@partpark.example', 'sBoM Studio · Repozytorium')
  await t.page.waitForSelector('.repo li')

  // Bez nazwy i kodu, za duży plik, plik nie do odczytania: komunikat, repozytorium bez zmian (US7 K3, K4).
  await file.setInputFiles(step)
  ok((await alert()).includes('Najpierw wpisz nazwę i kod produktu'), 'import bez nazwy i kodu: ' + (await alert()))
  await t.page.fill('#imp-name', 'Wózek platformowy WP 300')
  await t.page.fill('#imp-code', 'WP-TEST')
  await file.setInputFiles({ name: 'duzy.step', mimeType: 'application/octet-stream', buffer: Buffer.alloc(21 * 1024 * 1024) })
  ok((await alert()).includes('Plik ma 21,0 MB. Import przyjmuje pliki STEP do 20 MB.'), 'za duży plik: ' + (await alert()))
  await file.setInputFiles({ name: 'zly.step', mimeType: 'application/octet-stream', buffer: Buffer.from('to nie jest plik STEP') })
  await t.page.waitForFunction(() => document.querySelector('.import [role=alert]')?.textContent?.includes('Nie udało się odczytać'), null, { timeout: 90000 })
  ok((await repo().count()) === 1 && t.db.products.length === 3 && !t.db.calls.some((c) => c.path.includes('import_model')), 'repozytorium zmienione po nieudanym imporcie')

  // Udany import: szkic z elementami nazwanymi jak komponenty w pliku (US7 K2).
  await file.setInputFiles(step)
  await imported()
  const names = await t.page.locator('.side-list .prow-name').allInnerTexts()
  ok(names.length === 8 && ['Platforma', 'Uchwyt', 'Kolo 1', 'Os 2'].every((n) => names.includes(n)), 'elementy z pliku STEP: ' + names.join(', '))
  ok((await t.page.locator('.side-list li[data-state=element]').count()) === 8, 'element z importu jest od razu częścią zamienną')
  const draft = t.db.products.find((x) => x.code === 'WP-TEST')
  ok(draft && draft.sbom_version === null && t.db.parts['WP-TEST'].every((x) => x.geometry[0].t === 'mesh' && x.geometry[0].v.length > 20), 'szkic na serwerze')
  await t.page.waitForTimeout(1200)
  await snap(t, '17-import-step')

  // Szkic da się usunąć.
  await t.page.locator('.st', { hasText: 'Repozytorium' }).click()
  const szkic = t.page.locator('.repo li[data-state=szkic]')
  ok((await repo().count()) === 2 && flat(await szkic.innerText()).includes('części zamienne: 0 z 8'), 'wiersz szkicu: ' + flat(await szkic.innerText()))
  await szkic.locator('button', { hasText: 'Usuń szkic' }).click()
  await szkic.locator('button', { hasText: 'Tak, usuń' }).click()
  await t.page.waitForFunction(() => document.querySelectorAll('.repo li').length === 1)
  ok(t.db.products.length === 3 && !t.db.parts['WP-TEST'], 'szkic został na serwerze po usunięciu')

  // Drugi import, zatwierdzenie platformy i publikacja wersji 1.
  await t.page.fill('#imp-name', 'Wózek platformowy WP 300')
  await t.page.fill('#imp-code', 'WP-300')
  await file.setInputFiles(step)
  await imported()
  const platform = t.page.locator('.side-list li', { hasText: 'Platforma' })
  await platform.locator('.prow').click()
  await platform.locator('input[id^=ed-index]').fill('WP-300-01')
  await platform.locator('input[id^=ed-price]').fill('420')
  await platform.locator('.ed-approve').click()
  await t.page.waitForFunction(() => document.querySelector('.act-info small')?.textContent?.includes('wersja robocza zapisana'))
  await primary.click()
  await waitTitle(t, 'sBoM Studio · Publikacja')
  ok((await primary.innerText()) === 'Opublikuj sBoM v1' && !(await primary.isDisabled()), 'publikacja pierwszej wersji')
  await primary.click()
  await t.page.waitForSelector('.notice.done')
  ok((await t.page.locator('.notice.done').innerText()) === 'Opublikowano sBoM v1.', 'komunikat po publikacji szkicu')
  await t.page.locator('.st', { hasText: 'Repozytorium' }).click()
  const fresh = t.page.locator('.repo li', { hasText: 'WP-300' })
  ok((await fresh.getAttribute('data-state')) === 'opublikowany' && (await fresh.locator('button', { hasText: 'Usuń szkic' }).count()) === 0, 'opublikowany produkt ma „Usuń szkic”')
  ok(t.rest().every((c) => c.aal === 'aal2'), 'zapytanie o dane bez drugiego składnika')

  await t.page.click('.hdr .secondary')
  await login('klient@partpark.example', 'Katalog')
  await t.page.waitForSelector('.card-btn')
  ok((await t.page.locator('.card-btn').count()) === 4, 'katalog klienta po publikacji nowego produktu: ' + (await t.page.locator('.card-btn').count()))
  await t.page.click('.card-btn:has-text("Wózek platformowy WP 300")')
  await t.page.waitForSelector('.viewer[data-ready=tak] canvas')
  ok((await t.page.locator('.prow').count()) === 1 && flat(await t.page.locator('.prow').innerText()).includes('WP-300-01'), 'lista części nowego produktu u klienta')
  // Konwerter ma licencję LGPL-2.1: aplikacja podaje teksty licencji razem z biblioteką.
  for (const name of ['license.occt-import-js.txt', 'license.occt.txt']) {
    const text = await t.page.evaluate((n) => fetch('/licenses/' + n).then((r) => r.text()), name)
    ok(text.includes('GNU LESSER GENERAL PUBLIC LICENSE'), 'brak tekstu licencji: ' + name)
  }
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await scenario('producent: ekran „Poczta” zmienia adres BOK swojego producenta (US10)', async () => {
  const t = await open('/')
  await waitTitle(t, 'Zaloguj się')
  await t.signIn('producent@partpark.example')
  await waitTitle(t, 'Wpisz kod z aplikacji uwierzytelniającej')
  await t.code()
  await waitTitle(t, 'sBoM Studio · Repozytorium')
  await t.page.click('.st[aria-label="Poczta"]')
  await waitTitle(t, 'sBoM Studio · Poczta')
  const field = t.page.locator('#bok')
  const save = t.page.locator('.actbar .primary')
  await t.page.waitForFunction(() => document.querySelector('#bok')?.value === 'part.park@proton.me')
  ok((await save.innerText()) === 'Zapisz' && (await save.isDisabled()), '„Zapisz” bez zmiany adresu')
  ok(flat(await t.page.locator('.lead').innerText()).startsWith('Producent: Producent B.'), 'opis sekcji: ' + (await t.page.locator('.lead').innerText()))
  await field.fill('bok-b@firma')
  await save.click()
  ok(flat(await t.alert()).includes('Wpisz poprawny adres e-mail') && (await field.getAttribute('aria-invalid')) === 'true', 'błędny adres: ' + (await t.alert()))
  ok(!t.db.calls.some((c) => c.method === 'PATCH'), 'zapis błędnego adresu')
  await field.fill('bok-b@firma.example')
  await save.click()
  await t.page.waitForSelector('.notice.done')
  ok((await t.page.locator('.notice.done').innerText()) === 'Zapisano adres BOK.', 'potwierdzenie zapisu')
  ok(t.db.bok['pr-b'] === 'bok-b@firma.example', 'adres w bazie: ' + t.db.bok['pr-b'])
  ok(flat(await t.page.locator('.act-info b').innerText()) === 'Adres BOK: bok-b@firma.example' && (await save.isDisabled()), 'pasek akcji po zapisie')
  const patch = t.db.calls.filter((c) => c.method === 'PATCH')
  ok(patch.length === 1 && patch[0].path === '/rest/v1/producers' && patch[0].aal === 'aal2', 'żądanie zapisu: ' + JSON.stringify(patch))
  const fits = await t.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
  ok(fits, 'ekran „Poczta” mieści się w szerokości telefonu')
  await snap(t, '31-poczta-telefon')
  // US10 K2: po odświeżeniu strony nowy adres jest w polu.
  await t.page.reload()
  await waitTitle(t, 'sBoM Studio · Repozytorium')
  await t.page.click('.st[aria-label="Poczta"]')
  await t.page.waitForFunction(() => document.querySelector('#bok')?.value === 'bok-b@firma.example')
  ok(!t.problems.length, t.problems.join(' | '))
  await t.ctx.close()
})

await browser.close()
server.close()
console.log(failed ? `FAILED: ${failed}` : 'ALL OK')
process.exit(failed ? 1 : 0)
