import { strToU8, zipSync } from 'fflate'
import { kitOf, zl } from './catalog'
import type { KitLine, Model, Part, Product, Selection } from './catalog'
import { supabase } from './supabase'

/**
 * Zapytanie ofertowe (SPEC: US5, US6; ekrany K3 „Zapytanie” i K4 „Potwierdzenie”).
 * Pliki XML i PDF powstają w przeglądarce klienta. Układ plików jest taki jak w prototypie.
 * Wysyłka e-mailem idzie przez funkcję Supabase „wyslij-zapytanie” (supabase/functions). Gdy funkcja nie jest
 * włączona, klient pobiera pliki i wysyła je sam na adres biura obsługi klienta (BOK) producenta.
 */

export type RfqForm = {
  company: string
  person: string
  nip: string
  phone: string
  email: string
  site: string
  serial: string
  urgent: boolean
  install: boolean
  notes: string
}

export type Defaults = Pick<RfqForm, 'company' | 'person' | 'nip' | 'phone' | 'email' | 'site'>

/** Sześć pól wymaganych w kolejności formularza, z nazwą do komunikatu „Uzupełnij pola: …”. */
export const REQUIRED: readonly (readonly [keyof Defaults, string])[] = [
  ['company', 'Firma'],
  ['person', 'Osoba kontaktowa'],
  ['nip', 'NIP'],
  ['phone', 'Telefon'],
  ['email', 'E-mail'],
  ['site', 'Adres dostawy'],
]

export const formFrom = (d: Defaults | null): RfqForm => ({
  company: '',
  person: '',
  nip: '',
  phone: '',
  email: '',
  site: '',
  ...d,
  serial: '',
  urgent: false,
  install: false,
  notes: '',
})

/** Nazwy pustych pól wymaganych. */
export const missing = (f: RfqForm) => REQUIRED.filter(([k]) => !f[k].trim()).map(([, label]) => label)

export const emailOk = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.trim())

type DefaultsRow = {
  company_name: string | null
  contact_person: string | null
  tax_id: string | null
  phone: string | null
  contact_email: string | null
  delivery_address: string | null
}

/**
 * Domyślne dane firmy z profilu klienta (wpisuje je administrator PartPark w panelu Supabase).
 * Gdy danych nie ma albo nie da się ich wczytać, formularz jest pusty: zapytanie i tak można utworzyć.
 */
export async function loadDefaults(userId: string): Promise<Defaults | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('company_name, contact_person, tax_id, phone, contact_email, delivery_address')
    .eq('user_id', userId)
    .maybeSingle()
  if (error || !data) return null
  const d = data as DefaultsRow
  return {
    company: d.company_name ?? '',
    person: d.contact_person ?? '',
    nip: d.tax_id ?? '',
    phone: d.phone ?? '',
    email: d.contact_email ?? '',
    site: d.delivery_address ?? '',
  }
}

export type ProducerInfo = { id: string; name: string; bok: string | null }

/** Nazwy i adresy BOK producentów zaznaczonych części. Baza oddaje producentów opublikowanych produktów. */
export async function loadProducers(ids: string[]): Promise<ProducerInfo[]> {
  const { data, error } = await supabase.from('producers').select('id, name, bok_email').in('id', ids)
  if (error) throw error
  return (data as { id: string; name: string; bok_email: string | null }[]).map((p) => ({
    id: p.id,
    name: p.name,
    bok: p.bok_email,
  }))
}

/** Pozycje zaznaczenia ułożone tak jak w tabeli: producent → produkt → część z kompletem. */
export type Group = {
  producer: ProducerInfo
  products: { product: Product; items: { part: Part; kit: KitLine[] }[] }[]
  total: number
  indices: number
}

export function groups(models: Map<string, Model>, selection: Selection, producers: Map<string, ProducerInfo>): Group[] {
  const out = new Map<string, Group>()
  const codes = new Map<string, Set<string>>()
  for (const [partId, productId] of selection) {
    const model = models.get(productId)
    const part = model?.byId.get(partId)
    if (!model || !part || !part.spare || part.index === null || part.price === null) continue
    const product = model.product
    let g = out.get(product.producerId)
    if (!g) {
      g = {
        producer: producers.get(product.producerId) ?? { id: product.producerId, name: product.producer, bok: null },
        products: [],
        total: 0,
        indices: 0,
      }
      out.set(product.producerId, g)
      codes.set(product.producerId, new Set())
    }
    let p = g.products.find((x) => x.product.id === product.id)
    if (!p) {
      p = { product, items: [] }
      g.products.push(p)
    }
    // Element kompletu zaznaczony osobno jest osobną pozycją, więc w komplecie się nie liczy.
    const kit = kitOf(model, part, selection).filter((k) => !k.separate)
    p.items.push({ part, kit })
    g.total += part.price + kit.reduce((s, k) => s + k.price * k.quantity, 0)
    const c = codes.get(product.producerId)!
    c.add(part.index)
    for (const k of kit) c.add(k.code)
    g.indices = c.size
  }
  return [...out.values()]
}

export type RfqLine = {
  n: number
  type: 'part' | 'kit'
  /** Numer pozycji części, do której należy pozycja kompletu. */
  parent: number | null
  required: boolean
  code: string
  name: string
  qty: number
  price: number
  product: { code: string; name: string; sbomVersion: number | null }
  /** Klucz elementu modelu: pozwala producentowi znaleźć część na swoim modelu. */
  node: string | null
}

export type Rfq = {
  no: string
  date: Date
  producer: ProducerInfo
  lines: RfqLine[]
  total: number
  form: RfqForm
}

const pad = (n: number) => String(n).padStart(2, '0')
const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/**
 * Jedno zapytanie na producenta. Numer: RFQ-RRRRMMDD-NNNN-k, gdzie k to kolejny producent.
 * Przy wysyłce e-mailem numery nadaje baza (`numbers`, z rezerwacji). Bez wysyłki NNNN jest losowe,
 * a numer nadaje przeglądarka i nie jest nigdzie zapisany.
 */
export function buildRfqs(list: Group[], models: Map<string, Model>, form: RfqForm, date = new Date(), numbers?: string[]): Rfq[] {
  const rnd = 1000 + (crypto.getRandomValues(new Uint16Array(1))[0] % 9000)
  const stamp = day(date).replaceAll('-', '')
  return list.map((g, i) => {
    const lines: RfqLine[] = []
    for (const { product, items } of g.products) {
      const meta = { code: product.code, name: product.name, sbomVersion: product.sbomVersion }
      const model = models.get(product.id)
      for (const { part, kit } of items) {
        const n = lines.length + 1
        lines.push({ n, type: 'part', parent: null, required: true, code: part.index!, name: part.name, qty: 1, price: part.price!, product: meta, node: part.key })
        for (const k of kit)
          lines.push({
            n: lines.length + 1,
            type: 'kit',
            parent: n,
            required: k.required,
            code: k.code,
            name: k.name,
            qty: k.quantity,
            price: k.price,
            product: meta,
            node: k.partId ? (model?.byId.get(k.partId)?.key ?? null) : null,
          })
      }
    }
    return {
      no: numbers?.[i] ?? `RFQ-${stamp}-${rnd}-${i + 1}`,
      date,
      producer: g.producer,
      lines,
      total: lines.reduce((s, l) => s + l.price * l.qty, 0),
      form: { ...form },
    }
  })
}

export const DISCLAIMER =
  'Ceny są poglądowe i nie stanowią oferty handlowej. Wymagają potwierdzenia przez biuro obsługi klienta, które prześle ostateczną ofertę.'

export const datePl = (d: Date) => d.toLocaleDateString('pl-PL')
export const urgency = (f: RfqForm) => (f.urgent ? 'pilne, produkt wyłączony z użytku' : 'standard')
/** Kwota do pliku PDF: bez twardych spacji, których nie ma w każdym kroju. */
export const pdfZl = (n: number) => zl(n).replace(/[  ]/g, ' ')

const money = (n: number) => n.toFixed(2)
// Znaki sterujące są niedozwolone w XML 1.0; tekst od klienta może je zawierać po wklejeniu.
const x = (s: string | number | boolean | null) =>
  String(s ?? '')
    // oxlint-disable-next-line no-control-regex -- celowo usuwa znaki sterujące
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

function isoWithZone(d: Date) {
  const o = -d.getTimezoneOffset()
  const a = Math.abs(o)
  return `${day(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${o >= 0 ? '+' : '-'}${pad(Math.floor(a / 60))}:${pad(a % 60)}`
}

/** Plik XML zapytania. Kwoty z kropką dziesiętną (1099.40), ilości w sztukach. */
export function rfqXml(r: Rfq): string {
  const f = r.form
  const lines = r.lines
    .map(
      (l) => `    <Line number="${l.n}" type="${l.type}"${l.parent ? ` parentLine="${l.parent}" required="${l.required}"` : ''}>
      <ItemCode>${x(l.code)}</ItemCode>
      <Name>${x(l.name)}</Name>
      <Quantity unit="szt">${l.qty}</Quantity>
      <IndicativeUnitNetPrice>${money(l.price)}</IndicativeUnitNetPrice>
      <IndicativeNetAmount>${money(l.price * l.qty)}</IndicativeNetAmount>
      <Product code="${x(l.product.code)}" name="${x(l.product.name)}" sbomVersion="${l.product.sbomVersion ?? ''}"${l.node ? ` nodeId="${x(l.node)}"` : ''}/>
    </Line>`,
    )
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<RequestForQuotation xmlns="urn:partpark:rfq:1.0" version="1.0">
  <Header>
    <RfqNumber>${x(r.no)}</RfqNumber>
    <IssueDateTime>${isoWithZone(r.date)}</IssueDateTime>
    <Language>pl</Language>
    <Currency>PLN</Currency>
    <PriceBasis>indicative</PriceBasis>
    <Disclaimer>${x(DISCLAIMER)}</Disclaimer>
  </Header>
  <Supplier>
    <Name>${x(r.producer.name)}</Name>
    <CustomerServiceEmail>${x(r.producer.bok)}</CustomerServiceEmail>
  </Supplier>
  <Buyer>
    <Company>${x(f.company)}</Company>
    <TaxId>${x(f.nip)}</TaxId>
    <Contact><Name>${x(f.person)}</Name><Email>${x(f.email)}</Email><Phone>${x(f.phone)}</Phone></Contact>
    <DeliveryAddress>${x(f.site)}</DeliveryAddress>
  </Buyer>
  <Request>
    <Urgency>${f.urgent ? 'urgent' : 'standard'}</Urgency>
    <InstallationQuoteRequested>${f.install}</InstallationQuoteRequested>
    <ProductSerialNumber>${x(f.serial)}</ProductSerialNumber>
    <Notes>${x(f.notes)}</Notes>
  </Request>
  <Lines>
${lines}
  </Lines>
  <Totals>
    <LineCount>${r.lines.length}</LineCount>
    <IndicativeNetTotal>${money(r.total)}</IndicativeNetTotal>
  </Totals>
</RequestForQuotation>
`
}

/** Paczka ZIP z plikami XML i PDF jednego zapytania. */
export function rfqZip(r: Rfq, pdf: Uint8Array): Uint8Array {
  return zipSync(
    { [`${r.no}.xml`]: strToU8(rfqXml(r)), [`${r.no}.pdf`]: [pdf, { level: 0 }] },
    { level: 6, mtime: r.date },
  )
}

/** Plik PDF zapytania. Biblioteka PDF jest w osobnej paczce, pobieranej dopiero przy pierwszym pliku. */
export const rfqPdfOf = async (r: Rfq) => (await import('./rfqPdf')).rfqPdf(r)

const FN = 'wyslij-zapytanie'

/** Czy wysyłka e-mailem jest włączona: funkcja istnieje i ma klucz usługi pocztowej. Każdy błąd znaczy „nie”. */
export async function mailReady(): Promise<boolean> {
  try {
    const { data, error } = await supabase.functions.invoke(FN, { method: 'GET' })
    return !error && (data as { ready?: unknown } | null)?.ready === true
  } catch {
    return false
  }
}

/** Wyczerpany limit 20 zapytań na dobę (baza zwraca wskazówkę `limit`). */
export class LimitError extends Error {}

/** Treść zapytania zapisana w bazie: z niej lista zapytań odtwarza podgląd i pliki. */
type Content = { date: string; form: RfqForm; lines: RfqLine[]; total: number }

/**
 * Zapis zapytań w bazie (jedno na producenta) przed podglądem i wysyłką. Baza nadaje numery, podaje adres BOK
 * producenta i pilnuje limitu 20 zapytań na konto w ciągu doby. Wynik: te same zapytania z numerami z bazy.
 */
export async function createRfqs(rfqs: Rfq[]): Promise<Rfq[]> {
  const items = rfqs.map((r) => ({
    producer_id: r.producer.id,
    content: { date: r.date.toISOString(), form: r.form, lines: r.lines, total: r.total } satisfies Content,
  }))
  const { data, error } = await supabase.rpc('create_rfqs', { p_items: items })
  if (error) throw error.hint === 'limit' ? new LimitError(error.message) : error
  const rows = data as { producer_id: string; rfq_number: string; bok_email: string | null }[]
  return rfqs.map((r) => {
    const row = rows.find((x) => x.producer_id === r.producer.id)
    if (!row) throw new Error('Brak numeru zapytania dla producenta.')
    return { ...r, no: row.rfq_number, producer: { ...r.producer, bok: row.bok_email } }
  })
}

export type SendState = 'utworzone' | 'wysyłanie' | 'wysłane' | 'odrzucone'
export type OfferState = 'w przygotowaniu' | 'oferta wysłana'

/**
 * Wiersz listy zapytań: zapytanie odtworzone z bazy, stan wysyłki, liczba prób, czas ostatniej próby
 * i status od producenta.
 */
export type RfqRow = {
  rfq: Rfq
  send: SendState
  attempts: number
  claimedAt: Date | null
  sentAt: Date | null
  offer: OfferState | null
  offerAt: Date | null
}

export const SEND_LABEL: Record<SendState, string> = {
  utworzone: 'nie wysłane',
  wysyłanie: 'wysyłka w toku',
  wysłane: 'wysłane e-mailem',
  odrzucone: 'wysyłka nieudana',
}

/** Najwięcej prób wysyłki jednego zapytania (pilnuje tego baza). */
export const MAX_ATTEMPTS = 5

/** Komunikat przy przycisku „Wyślij”, dopóki wysyłka e-mailem nie jest włączona. */
export const MAIL_OFF = 'Wysyłka e-mailem z aplikacji jest wyłączona. Pobierz ZIP i wyślij go na adres biura obsługi klienta.'

/**
 * Czy klient może wysłać zapytanie z listy: jeszcze nie wysłane, wysyłka nieudana albo wysyłka, która utknęła
 * na dłużej niż 5 minut; najwyżej 5 prób. To samo sprawdza baza przy przejęciu numeru.
 */
export function canSend(row: Pick<RfqRow, 'send' | 'attempts' | 'claimedAt'>, now = Date.now()): boolean {
  if (row.attempts >= MAX_ATTEMPTS) return false
  if (row.send === 'utworzone' || row.send === 'odrzucone') return true
  return row.send === 'wysyłanie' && row.claimedAt !== null && now - row.claimedAt.getTime() > 5 * 60_000
}
export const OFFER_STATES: OfferState[] = ['w przygotowaniu', 'oferta wysłana']

type RfqDbRow = {
  rfq_number: string
  producer_id: string
  created_at: string
  status: SendState
  offer_status: OfferState | null
  offer_status_at: string | null
  send_attempts?: number | null
  claimed_at?: string | null
  finished_at?: string | null
  bok_email: string | null
  content: Partial<Content> | null
  producers: { name: string } | null
}

const ROW =
  'rfq_number, producer_id, created_at, status, send_attempts, claimed_at, finished_at, offer_status, offer_status_at, bok_email, content, producers(name)'

function fromDb(r: RfqDbRow): RfqRow {
  const c = r.content ?? {}
  const lines = Array.isArray(c.lines) ? c.lines : []
  return {
    rfq: {
      no: r.rfq_number,
      date: new Date(c.date ?? r.created_at),
      producer: { id: r.producer_id, name: r.producers?.name ?? '', bok: r.bok_email },
      lines,
      total: typeof c.total === 'number' ? c.total : lines.reduce((s, l) => s + l.price * l.qty, 0),
      form: { ...formFrom(null), ...(c.form ?? {}) },
    },
    send: r.status,
    attempts: r.send_attempts ?? 0,
    claimedAt: r.claimed_at ? new Date(r.claimed_at) : null,
    sentAt: r.status === 'wysłane' && r.finished_at ? new Date(r.finished_at) : null,
    offer: r.offer_status,
    offerAt: r.offer_status_at ? new Date(r.offer_status_at) : null,
  }
}

/**
 * Lista zapytań, najnowsze na górze (do 100). Klient pyta o swoje zapytania (`user`), producent o zapytania
 * do swojego producenta (`producer`): konto z kilkoma rolami widzi w bazie jedne i drugie.
 */
export async function listRfqs(by: { user: string } | { producer: string }): Promise<RfqRow[]> {
  const query = supabase.from('rfq_sends').select(ROW)
  const filtered = 'user' in by ? query.eq('user_id', by.user) : query.eq('producer_id', by.producer)
  const { data, error } = await filtered.order('created_at', { ascending: false }).limit(100)
  if (error) throw error
  return (data as unknown as RfqDbRow[]).map(fromDb)
}

/** Status od producenta. Baza przyjmie go tylko od producenta, do którego jest zapytanie. */
export async function setOfferStatus(no: string, status: OfferState | null): Promise<void> {
  const { error } = await supabase.rpc('set_offer_status', { p_number: no, p_status: status })
  if (error) throw error
}

/** Wynik wysyłki; `to` to adres BOK, na który funkcja wysłała (albo próbowała wysłać) wiadomość. */
export type Delivery = { ok: true; to?: string | null } | { ok: false; reason: string; to?: string | null }

function base64(bytes: Uint8Array) {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

/**
 * Wysyłka jednego zapytania. Adresata wybiera funkcja na serwerze: adres BOK zapisany przy rezerwacji numeru.
 * Odpowiedź BOK trafia na e-mail z formularza i do skrzynki platformy.
 */
export async function sendRfq(r: Rfq, pdf: Uint8Array): Promise<Delivery> {
  try {
    const { data, error } = await supabase.functions.invoke(FN, {
      body: { number: r.no, pdf: base64(pdf), xml: rfqXml(r), replyTo: r.form.email.trim() },
    })
    let answer = data as { ok?: boolean; reason?: string; to?: string | null } | null
    // Odmowa funkcji (np. wyczerpany limit prób) przychodzi z kodem błędu HTTP, a powód jest w treści odpowiedzi.
    const context = (error as { context?: unknown } | null)?.context
    if (error && context instanceof Response) answer = await context.json().catch(() => null)
    if (!answer || (error && !answer.reason)) return { ok: false, reason: 'Nie udało się połączyć z serwerem poczty.' }
    return answer.ok ? { ok: true, to: answer.to } : { ok: false, reason: answer.reason ?? 'Serwer poczty odrzucił wiadomość.', to: answer.to }
  } catch {
    return { ok: false, reason: 'Nie udało się połączyć z serwerem poczty.' }
  }
}

/**
 * Wysyłka zapytania, które jest już w bazie: plik PDF z treści zapytania, potem funkcja wysyłki.
 * Adres BOK bierze funkcja z bazy, więc przeglądarka go nie sprawdza.
 */
export async function sendStored(r: Rfq): Promise<Delivery> {
  let pdf: Uint8Array
  try {
    pdf = await rfqPdfOf(r)
  } catch {
    return { ok: false, reason: 'Nie udało się przygotować pliku PDF.' }
  }
  return sendRfq(r, pdf)
}

/** Pobranie pliku przez przeglądarkę. Adres pliku żyje kilka sekund i nie wychodzi poza kartę. */
export function save(name: string, data: Uint8Array | string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data as BlobPart], { type }))
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

/** Odmiana liczebnika: 1 indeks, 2 indeksy, 5 indeksów. */
export function plural(n: number, one: string, few: string, many: string) {
  if (n === 1) return `${n} ${one}`
  const d = n % 10
  const t = n % 100
  return `${n} ${d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many}`
}
