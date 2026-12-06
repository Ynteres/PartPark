// Testy ekranów logowania w przeglądarce (Playwright, Chromium).
// Aplikacja jest budowana i podawana z nagłówkami z vercel.json, razem z Content-Security-Policy.
// Supabase zastępuje atrapa odpowiedzi HTTP w tym pliku: testy sprawdzają zachowanie ekranów,
// a reguły dostępu w bazie sprawdza osobno tests/rls.test.mjs.
import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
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
  },
})
const HEADERS = Object.fromEntries(
  JSON.parse(readFileSync(join(APP, 'vercel.json'), 'utf8')).headers[0].headers.map((h) => [h.key, h.value]),
)
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff' }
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
const PRODUCTS = [
  { id: 'p1', code: 'PT-2500', name: 'Wózek paletowy ręczny PT 2500', producers: { name: 'Producent B' } },
  { id: 'p2', code: 'ER-300', name: 'Krzesło obrotowe Ergo 300', producers: { name: 'Producent C' } },
  { id: 'p3', code: 'HT-50-160', name: 'Pompa odśrodkowa HT 50-160', producers: { name: 'Producent D' } },
]
function freshDb() {
  const u = (id, email, role, see, factor = true) => ({ id, email, role, see, password: PASSWORD, factors: factor ? [{ id: 'f-' + id, factor_type: 'totp', status: 'verified' }] : [] })
  return {
    users: [
      u('u-klient', 'klient@partpark.example', 'klient', ['p3']),
      u('u-producent', 'producent@partpark.example', 'producent', ['p1']),
      u('u-admin', 'administrator@partpark.example', 'administrator', ['p1', 'p2', 'p3']),
      u('u-nowy', 'nowy@partpark.example', 'klient', ['p1'], false),
      u('u-bezroli', 'bezroli@partpark.example', null, []),
      { ...u('u-zaproszony', 'zaproszony@partpark.example', 'klient', ['p2'], false), password: null },
    ],
    calls: [],
  }
}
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
    if (url.searchParams.get('user_id')) return send(200, me.role ? [{ role: me.role }] : [])
    return send(200, me.role === 'administrator' ? db.users.filter((x) => x.role).map((x) => ({ role: x.role })) : [{ role: me.role }])
  }
  if (path === '/rest/v1/products') {
    return send(200, claims.aal === 'aal2' ? PRODUCTS.filter((p) => me.see.includes(p.id)).sort((a, b) => a.name.localeCompare(b.name, 'pl')) : [])
  }
  return send(404, { msg: 'atrapa nie zna ' + path })
}

// ---------- narzędzia testów
// Domyślnie Chromium pobrane przez Playwright. Zmienna PW_CHANNEL wybiera przeglądarkę z systemu
// (msedge albo chrome), gdy Chromium nie da się pobrać.
const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {})
async function open(path = '/', { offline = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 })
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
const snap = async (t, name) => {
  if (process.env.SHOTS) await t.page.screenshot({ path: join(process.env.SHOTS, name + '.png') })
}
const waitTitle = (t, text) => t.page.waitForFunction((x) => document.querySelector('h1')?.textContent === x, text, { timeout: 8000 })
async function scenario(name, fn) {
  const before = failed
  try {
    await fn()
  } catch (e) {
    failed++
    console.log('  FAIL (wyjątek):', String(e.message).split('\n')[0])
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

await scenario('klient: hasło, kod, katalog tylko ze wskazanym produktem, wylogowanie', async () => {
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
  ok((await t.page.locator('.products li').count()) === 1 && body.includes('Pompa odśrodkowa HT 50-160'), 'katalog klienta: ' + body.slice(0, 200))
  ok(!body.includes('Wózek paletowy') && !body.includes('Krzesło'), 'klient widzi cudzy produkt')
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
  await p.page.waitForSelector('.products li')
  const pb = await p.page.locator('body').innerText()
  ok((await p.page.locator('.products li').count()) === 1 && pb.includes('Wózek paletowy') && pb.includes('Producent B') && !pb.includes('Pompa'), 'ekran producenta: ' + pb.slice(0, 200))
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
  ok((await a.page.locator('.tiles dd').allInnerTexts()).join('/') === '3/1/1', 'kafle kont: ' + (await a.page.locator('.tiles dd').allInnerTexts()).join('/'))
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
  ok((await t.page.locator('body').innerText()).includes('Krzesło obrotowe Ergo 300'), 'zaproszony klient nie widzi swojego produktu')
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

await browser.close()
server.close()
console.log(failed ? `FAILED: ${failed}` : 'ALL OK')
process.exit(failed ? 1 : 0)
