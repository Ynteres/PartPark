import { strToU8, zipSync } from 'fflate'
import { kitOf, zl } from './catalog'
import type { KitLine, Model, Part, Product, Selection } from './catalog'
import { supabase } from './supabase'

/**
 * Zapytanie ofertowe (SPEC: US5, US6; ekrany K3 „Zapytanie” i K4 „Potwierdzenie”).
 * Pliki XML i PDF powstają w przeglądarce klienta. Wysyłki e-mailem jeszcze nie ma: klient pobiera pliki
 * i wysyła je sam na adres biura obsługi klienta (BOK) producenta. Układ plików jest taki jak w prototypie.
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
 * Jedno zapytanie na producenta. Numer: RFQ-RRRRMMDD-NNNN-k, gdzie NNNN jest losowe, a k to kolejny producent.
 * Numer nadaje przeglądarka i nie jest nigdzie zapisany; zapis zapytań dojdzie razem z wysyłką e-mailem.
 */
export function buildRfqs(list: Group[], models: Map<string, Model>, form: RfqForm, date = new Date()): Rfq[] {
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
      no: `RFQ-${stamp}-${rnd}-${i + 1}`,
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
