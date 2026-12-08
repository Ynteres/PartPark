// PartPark: wysyłka zapytania ofertowego e-mailem do biura obsługi klienta (BOK) producenta (SPEC: M6, US6).
//
// Wywołuje ją przeglądarka klienta przez supabase.functions.invoke, z tokenem zalogowanego konta.
//   GET  → { ready }: czy wysyłka jest włączona (jest sekret RESEND_API_KEY). Bez niej strona działa jak wcześniej:
//          klient tworzy pliki i wysyła je sam.
//   POST → { number, pdf, xml, replyTo } → { ok, to, reason? }
//
// Adresata nie podaje przeglądarka: funkcja przejmuje numer zapytania w bazie (public.claim_rfq_send, z tokenem
// klienta) i dostaje aktualny adres BOK producenta. Baza pilnuje, że numer należy do tego konta, że wysłane
// zapytanie nie wychodzi drugi raz, że jedno zapytanie ma najwyżej 5 prób i że konto ma drugi składnik; limit
// 20 zapytań na dobę liczy tworzenie zapytań (public.create_rfqs). Funkcja nie używa klucza serwisowego.
//
// Wiadomość wysyła usługa pocztowa z API (Resend). Pole „Odpowiedz do” to e-mail klienta z formularza
// i skrzynka platformy part.park@proton.me (decyzja właściciela PartPark z 2026-12-08).
// Sekrety funkcji: RESEND_API_KEY (wpisuje właściciel PartPark), opcjonalnie RFQ_FROM, np. "PartPark <rfq@domena>".
// Bez własnej domeny usługa przyjmuje tylko nadawcę onboarding@resend.dev i wysyła tylko na adres właściciela konta usługi.

const PLATFORM = 'part.park@proton.me'
const DISCLAIMER =
  'Ceny są poglądowe i nie stanowią oferty handlowej. Wymagają potwierdzenia przez biuro obsługi klienta, które prześle ostateczną ofertę.'
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const NUMBER = /^RFQ-\d{8}-\d{4,}-\d{1,2}$/

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

/** Klucz publiczny projektu do Data API: z nagłówka żądania (supabase-js wysyła go zawsze) albo ze zmiennych funkcji. */
function publicKey(req: Request): string {
  const header = req.headers.get('apikey')
  if (header) return header
  try {
    const first = Object.values(JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}'))[0]
    if (typeof first === 'string') return first
  } catch {
    /* brak zmiennej z kluczami */
  }
  return Deno.env.get('SUPABASE_ANON_KEY') ?? ''
}

/** Wywołanie funkcji w bazie z tokenem klienta: reguły dostępu działają tak samo jak w przeglądarce. */
async function rpc(req: Request, name: string, args: Record<string, unknown>) {
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: publicKey(req), Authorization: req.headers.get('Authorization') ?? '', 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(10_000),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status} ${text.slice(0, 200)}`)
  return text ? JSON.parse(text) : null
}

function base64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

function body(number: string, producer: string, replyTo: string | null) {
  return [
    'Dzień dobry,',
    '',
    `w załącznikach jest zapytanie ofertowe ${number} do ${producer}, wysłane przez klienta z platformy PartPark: plik PDF do przeczytania i plik XML do systemu. Dane zamawiającego, indeksy, ilości i ceny poglądowe są w obu plikach.`,
    '',
    DISCLAIMER,
    '',
    replyTo
      ? `Odpowiedź na tę wiadomość trafi do zamawiającego (${replyTo}) i do PartPark (${PLATFORM}).`
      : `Odpowiedź na tę wiadomość trafi do PartPark (${PLATFORM}).`,
    '',
    'Wiadomość wysłała platforma PartPark.',
  ].join('\n')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const key = Deno.env.get('RESEND_API_KEY')
  if (req.method === 'GET') return json(200, { ready: Boolean(key) })
  if (req.method !== 'POST') return json(405, { ok: false, reason: 'Nieobsługiwana metoda.' })
  if (!key) return json(503, { ok: false, reason: 'Wysyłka e-mailem nie jest jeszcze włączona.' })

  let input: { number?: unknown; pdf?: unknown; xml?: unknown; replyTo?: unknown }
  try {
    input = await req.json()
  } catch {
    return json(400, { ok: false, reason: 'Błędne dane zapytania.' })
  }
  const { number, pdf, xml } = input
  const replyTo = typeof input.replyTo === 'string' && EMAIL.test(input.replyTo.trim()) ? input.replyTo.trim() : null
  if (
    typeof number !== 'string' ||
    !NUMBER.test(number) ||
    typeof xml !== 'string' ||
    xml.length > 500_000 ||
    !xml.includes(`<RfqNumber>${number}</RfqNumber>`) ||
    typeof pdf !== 'string' ||
    pdf.length > 4_000_000 ||
    !pdf.startsWith('JVBERi0') ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(pdf)
  ) {
    return json(400, { ok: false, reason: 'Błędne dane zapytania.' })
  }

  let claim: { bok_email: string | null; producer_name: string; attempt?: number }
  try {
    claim = await rpc(req, 'claim_rfq_send', { p_number: number })
  } catch (e) {
    console.error(String(e))
    const reason = String(e).includes('"hint":"attempts"')
      ? 'Limit 5 prób wysyłki tego zapytania jest wyczerpany.'
      : 'Tego zapytania nie można wysłać.'
    return json(403, { ok: false, reason })
  }
  const to = claim.bok_email
  const finish = (sent: boolean, detail: string) =>
    rpc(req, 'finish_rfq_send', { p_number: number, p_sent: sent, p_detail: detail }).catch((e) => console.error(String(e)))
  if (!to) {
    await finish(false, 'Producent nie ma adresu BOK.')
    return json(200, { ok: false, to: null, reason: 'Producent nie ma adresu biura obsługi klienta.' })
  }

  let detail: string
  let sent = false
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `${number}-${claim.attempt ?? 1}` },
      body: JSON.stringify({
        from: Deno.env.get('RFQ_FROM') ?? 'PartPark <onboarding@resend.dev>',
        to: [to],
        reply_to: replyTo && replyTo.toLowerCase() !== PLATFORM ? [replyTo, PLATFORM] : [PLATFORM],
        subject: `Zapytanie ofertowe ${number} · ${claim.producer_name}`,
        text: body(number, claim.producer_name, replyTo),
        attachments: [
          { filename: `${number}.pdf`, content: pdf },
          { filename: `${number}.xml`, content: base64Utf8(xml) },
        ],
      }),
      signal: AbortSignal.timeout(20_000),
    })
    const answer = await res.json().catch(() => ({}))
    sent = res.ok
    detail = res.ok ? `id ${answer.id ?? '?'}` : `HTTP ${res.status}: ${answer.message ?? answer.name ?? 'odmowa'}`
  } catch (e) {
    detail = `błąd połączenia: ${String(e).slice(0, 200)}`
  }
  await finish(sent, detail)
  if (!sent) console.error(`${number}: ${detail}`)
  return json(200, sent ? { ok: true, to } : { ok: false, to, reason: 'Serwer poczty odrzucił wiadomość.' })
})
