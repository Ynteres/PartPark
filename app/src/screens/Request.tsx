import { useState } from 'react'
import type { ReactNode } from 'react'
import { zl } from '../lib/catalog'
import { DISCLAIMER, MAIL_OFF, REQUIRED, SEND_LABEL, datePl, plural, rfqPdfOf, rfqXml, rfqZip, save, urgency } from '../lib/rfq'
import type { Delivery, Group, Rfq, RfqForm } from '../lib/rfq'
import { Alert } from '../ui'

export type RfqPane = 'items' | 'form'

/** Pierwsze zdanie zastrzeżenia jest pogrubione; poniżej 641 px zostaje samo pierwsze zdanie (DESIGN 6.8). */
function PriceNotice() {
  const [first, rest] = DISCLAIMER.split('. ', 2)
  return (
    <p className="price-notice">
      <span className="pn-icon" aria-hidden="true">
        i
      </span>
      <span>
        <b>{first}.</b>
        <span className="pn-more"> {rest}</span>
      </span>
    </p>
  )
}

const FIELDS: { key: (typeof REQUIRED)[number][0]; label: string; type: string; auto: string; max: number; wide?: boolean }[] = [
  { key: 'company', label: 'Firma', type: 'text', auto: 'organization', max: 200, wide: true },
  { key: 'person', label: 'Osoba kontaktowa', type: 'text', auto: 'name', max: 200, wide: true },
  { key: 'nip', label: 'NIP', type: 'text', auto: 'off', max: 40 },
  { key: 'phone', label: 'Telefon', type: 'tel', auto: 'tel', max: 40 },
  { key: 'email', label: 'E-mail', type: 'email', auto: 'email', max: 200, wide: true },
  { key: 'site', label: 'Adres dostawy', type: 'text', auto: 'street-address', max: 300, wide: true },
]

/** K3 Zapytanie: pozycje pogrupowane po producentach, suma szacunkowa, zastrzeżenie i formularz danych. */
export function RequestStep({
  list,
  net,
  indices,
  form,
  onField,
  error,
  invalid,
  pane,
  onPane,
}: {
  list: Group[]
  net: number
  indices: number
  form: RfqForm
  onField: <K extends keyof RfqForm>(key: K, value: RfqForm[K]) => void
  error: string | null
  invalid: Set<string>
  pane: RfqPane
  onPane: (p: RfqPane) => void
}) {
  return (
    <main className="rfq" data-pane={pane}>
      <div className="tabs" role="tablist" aria-label="Widok kroku Zapytanie">
        {(
          [
            ['items', 'Pozycje'],
            ['form', 'Dane do zapytania'],
          ] as [RfqPane, string][]
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" className={`tab tab-${id}`} aria-selected={pane === id} onClick={() => onPane(id)}>
            {label}
          </button>
        ))}
      </div>

      <section className="rfq-items" aria-labelledby="rfq-title">
        <h1 id="rfq-title">Zapytanie ofertowe</h1>
        <div className="ord-wrap">
          <table className="ord">
            <thead>
              <tr>
                <th>Typ</th>
                <th>Pozycja</th>
                <th>Indeks</th>
                <th className="r">Ilość</th>
                <th className="r">Wartość poglądowa</th>
              </tr>
            </thead>
            {list.map((g) => (
              <tbody key={g.producer.id}>
                <tr className="ord-pr">
                  <th colSpan={5} scope="rowgroup">
                    {g.producer.name}{' '}
                    <small>
                      {g.producer.bok ? `· zapytanie trafi na ${g.producer.bok}` : '· adres biura obsługi klienta nie jest ustawiony'}
                    </small>
                  </th>
                </tr>
                {g.products.map(({ product, items }) => [
                  <tr key={product.id} className="ord-prod">
                    <td colSpan={5}>
                      {product.name} <code>{product.code}</code> · sBoM v{product.sbomVersion}
                    </td>
                  </tr>,
                  ...items.flatMap(({ part, kit }) => [
                    <tr key={part.id} className="ord-part">
                      <td>
                        <span className="src p">część</span>
                      </td>
                      <td className="ord-name">
                        <b>{part.name}</b>
                      </td>
                      <td className="ord-code">
                        <code>{part.index}</code>
                      </td>
                      <td className="r ord-qty">1</td>
                      <td className="r ord-val">ok. {zl(part.price ?? 0)}</td>
                    </tr>,
                    ...kit.map((k, i) => (
                      <tr key={`${part.id}-${i}`} className="ord-kit">
                        <td>
                          <span className="src k">kit</span>
                        </td>
                        <td className="ord-name">{k.name}</td>
                        <td className="ord-code">
                          <code>{k.code}</code>
                        </td>
                        <td className="r ord-qty">{k.quantity}</td>
                        <td className="r ord-val">ok. {zl(k.price * k.quantity)}</td>
                      </tr>
                    )),
                  ]),
                ])}
              </tbody>
            ))}
          </table>
        </div>
        <div className="ord-foot">
          {list.length > 1 && (
            <dl className="ord-sums">
              {list.map((g) => (
                <div key={g.producer.id}>
                  <dt>{g.producer.name}</dt>
                  <dd>ok. {zl(g.total)}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="grand">
            <span>Szacunkowo netto</span>
            <b>{zl(net)}</b>
          </p>
          <p className="ord-count">
            {plural(indices, 'indeks', 'indeksy', 'indeksów')} · {plural(list.length, 'zapytanie', 'zapytania', 'zapytań')} · bez VAT i
            dostawy
          </p>
          <PriceNotice />
        </div>
      </section>

      <section className="rfq-form" aria-labelledby="rfq-form-title">
        <form noValidate onSubmit={(e) => e.preventDefault()}>
          <div className="form-head">
            <h2 id="rfq-form-title">Dane do zapytania</h2>
            <fieldset className="seg">
              <legend className="sr-only">Pilność</legend>
              <label>
                <input type="radio" name="urgency" checked={!form.urgent} onChange={() => onField('urgent', false)} />
                <span>Standard</span>
              </label>
              <label>
                <input type="radio" name="urgency" checked={form.urgent} onChange={() => onField('urgent', true)} />
                <span>Pilne (produkt wyłączony)</span>
              </label>
            </fieldset>
          </div>
          <p className="form-note">
            <b>Dane demonstracyjne.</b> Nie podawaj prawdziwych danych osób ani firm. Zmiany dotyczą tylko tego zapytania.
          </p>
          <Alert id="rfq-error">{error}</Alert>
          <div className="fields">
            {FIELDS.map((fd) => (
              <label key={fd.key} className={fd.wide ? 'wide' : undefined} htmlFor={`f-${fd.key}`}>
                <span>{fd.label}</span>
                <input
                  id={`f-${fd.key}`}
                  type={fd.type}
                  autoComplete={fd.auto}
                  maxLength={fd.max}
                  required
                  aria-invalid={invalid.has(fd.key) || undefined}
                  aria-describedby={invalid.has(fd.key) ? 'rfq-error' : undefined}
                  value={form[fd.key]}
                  onChange={(e) => onField(fd.key, e.target.value)}
                />
              </label>
            ))}
          </div>
          <details className="more">
            <summary>Dodatkowe informacje (opcjonalnie)</summary>
            <div className="fields">
              <label className="wide" htmlFor="f-serial">
                <span>Numer seryjny produktu</span>
                <input id="f-serial" type="text" autoComplete="off" maxLength={100} value={form.serial} onChange={(e) => onField('serial', e.target.value)} />
              </label>
              <label className="wide check">
                <input type="checkbox" checked={form.install} onChange={(e) => onField('install', e.target.checked)} />
                <span>Poproś o wycenę wymiany przez serwis</span>
              </label>
              <label className="wide" htmlFor="f-notes">
                <span>Uwagi</span>
                <textarea id="f-notes" rows={3} maxLength={1000} value={form.notes} onChange={(e) => onField('notes', e.target.value)} />
              </label>
            </div>
          </details>
        </form>
      </section>
    </main>
  )
}

/** Podgląd pliku PDF: jasna kartka z tym samym układem co plik. */
function Sheet({ r }: { r: Rfq }) {
  const f = r.form
  return (
    <div className="sheet">
      <div className="sheet-top">
        <h2>Zapytanie ofertowe</h2>
        <code>{r.no}</code>
      </div>
      <p className="sheet-meta">
        Data: {datePl(r.date)} · Pilność: {urgency(f)}
        {f.install ? ' · z wyceną wymiany przez serwis' : ''}
      </p>
      <div className="sheet-cols">
        <p>
          <b>Zamawiający</b>
          <br />
          {f.company}
          <br />
          NIP {f.nip}
          <br />
          {f.person}
          <br />
          {f.email} · {f.phone}
          <br />
          Dostawa: {f.site}
          {f.serial && (
            <>
              <br />
              Nr seryjny: {f.serial}
            </>
          )}
        </p>
        <p>
          <b>Adresat</b>
          <br />
          {r.producer.name}
          <br />
          Biuro obsługi klienta
          <br />
          {r.producer.bok ?? 'adres nie jest ustawiony'}
        </p>
      </div>
      <div className="sheet-table">
        <table>
          <thead>
            <tr>
              <th>Lp.</th>
              <th>Indeks</th>
              <th>Nazwa</th>
              <th className="r">Ilość</th>
              <th className="r">Cena pogl. netto</th>
              <th className="r">Wartość pogl.</th>
            </tr>
          </thead>
          <tbody>
            {r.lines.map((l) => (
              <tr key={l.n} className={l.type === 'kit' ? 'k' : undefined}>
                <td>{l.n}</td>
                <td>
                  <code>{l.code}</code>
                </td>
                <td>
                  {l.type === 'kit' ? (
                    <>
                      {l.name} <span>(komplet do poz. {l.parent})</span>
                    </>
                  ) : (
                    <>
                      <b>{l.name}</b>
                      <br />
                      <span>
                        {l.product.name} · sBoM v{l.product.sbomVersion}
                      </span>
                    </>
                  )}
                </td>
                <td className="r">{l.qty}</td>
                <td className="r">{zl(l.price)}</td>
                <td className="r">{zl(l.price * l.qty)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sheet-sum">
        <b>Szacunkowa wartość netto: {zl(r.total)}</b>
      </p>
      {f.notes && (
        <p>
          <b>Uwagi:</b> {f.notes}
        </p>
      )}
      <p className="sheet-dis">{DISCLAIMER}</p>
    </div>
  )
}

/** Tytuł potwierdzenia po wysyłce: ile zapytań wyszło. */
/** Powód nieudanej wysyłki, gdy mówi coś więcej niż samo odrzucenie przez serwer poczty. */
function reasonOf(d: Delivery | undefined) {
  if (!d || d.ok || d.reason === 'Serwer poczty odrzucił wiadomość.') return null
  return ` Powód: ${d.reason}`
}

function sentTitle(rfqs: Rfq[], sent: number) {
  if (rfqs.length === 1) return `Zapytanie ${rfqs[0].no} ${sent ? 'wysłane' : 'nie zostało wysłane'}`
  if (sent === rfqs.length) return `Wysłano ${plural(sent, 'zapytanie', 'zapytania', 'zapytań')}`
  return sent ? `Wysłano ${sent} z ${rfqs.length} zapytań` : 'Nie wysłano zapytań'
}

/**
 * K4 Potwierdzenie: numer zapytania, adres BOK, podgląd PDF i XML, pobranie plików.
 * `deliveries` to wynik wysyłki e-mailem dla każdego numeru; `null`, gdy wysyłka nie jest włączona
 * i klient wysyła pliki sam. Odrzucona wiadomość pokazuje informację z US6 K4 i te same przyciski pobrania.
 */
/**
 * Pliki jednego zapytania: segment „Podgląd PDF / XML”, przyciski pobrania, wiersz „Do” i podgląd.
 * Wspólne dla potwierdzenia, listy zapytań klienta i listy zapytań producenta.
 */
/**
 * „Wyślij” albo „Wyślij ponownie”. Dopóki wysyłka e-mailem nie jest włączona, przycisk jest nieaktywny,
 * a powód podaje zdanie wskazane w `describedBy` (SPEC: US13 K5).
 */
export function SendButton({ again, mail, busy, onSend, describedBy }: { again: boolean; mail: boolean | null; busy: boolean; onSend: () => void; describedBy?: string }) {
  const off = mail !== true
  return (
    <button
      type="button"
      className={(off ? 'secondary' : 'primary') + ' sm send-btn'}
      disabled={off || busy}
      aria-describedby={off ? describedBy : undefined}
      title={off ? MAIL_OFF : undefined}
      onClick={onSend}
    >
      {busy ? 'Wysyłam…' : again ? 'Wyślij ponownie' : 'Wyślij'}
    </button>
  )
}

export function RfqFiles({ r, state, send, zipPrimary = true }: { r: Rfq; state?: string | null; send?: ReactNode; zipPrimary?: boolean }) {
  const [view, setView] = useState<'pdf' | 'xml'>('pdf')
  const [busy, setBusy] = useState<'zip' | 'pdf' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function download(kind: 'zip' | 'pdf' | 'xml') {
    setError(null)
    if (kind === 'xml') {
      save(`${r.no}.xml`, rfqXml(r), 'application/xml')
      return
    }
    setBusy(kind)
    try {
      const pdf = await rfqPdfOf(r)
      if (kind === 'pdf') save(`${r.no}.pdf`, pdf, 'application/pdf')
      else save(`${r.no}.zip`, rfqZip(r, pdf), 'application/zip')
    } catch {
      setError('Nie udało się przygotować pliku PDF. Spróbuj ponownie albo pobierz sam plik XML.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <div className="done-bar">
        <div className="seg-btns" role="group" aria-label="Podgląd pliku">
          <button type="button" aria-pressed={view === 'pdf'} onClick={() => setView('pdf')}>
            Podgląd PDF
          </button>
          <button type="button" aria-pressed={view === 'xml'} onClick={() => setView('xml')}>
            XML
          </button>
        </div>
        <div className="done-dl">
          {send}
          <button type="button" className={(zipPrimary ? 'primary' : 'secondary') + ' sm'} disabled={busy !== null} onClick={() => download('zip')}>
            {busy === 'zip' ? 'Przygotowuję…' : 'Pobierz ZIP (XML + PDF)'}
          </button>
          <button type="button" className="secondary sm" disabled={busy !== null} onClick={() => download('pdf')}>
            {busy === 'pdf' ? 'Przygotowuję…' : 'Pobierz PDF'}
          </button>
          <button type="button" className="secondary sm" onClick={() => download('xml')}>
            Pobierz XML
          </button>
        </div>
      </div>
      <p className="done-meta">
        Do: <b>{r.producer.bok ?? 'adres nie jest ustawiony'}</b>
        {state ? ` · ${state}` : ''} · numer: <code>{r.no}</code>
        <span className="done-files">
          {' '}
          · pliki: <code>{r.no}.xml</code>, <code>{r.no}.pdf</code>
        </span>
      </p>
      <Alert>{error}</Alert>
      <div className="done-view" tabIndex={0} aria-label={view === 'pdf' ? 'Podgląd pliku PDF' : 'Podgląd pliku XML'}>
        {view === 'pdf' ? <Sheet r={r} /> : <pre className="xml">{rfqXml(r)}</pre>}
      </div>
    </>
  )
}

export function Confirmation({
  rfqs,
  deliveries,
  onResend,
}: {
  rfqs: Rfq[]
  deliveries: Map<string, Delivery> | null
  onResend?: (r: Rfq) => Promise<void>
}) {
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const r = rfqs[Math.min(index, rfqs.length - 1)]
  const missingBok = deliveries ? [] : rfqs.filter((q) => !q.producer.bok).map((q) => q.producer.name)
  const failed = deliveries ? rfqs.filter((q) => !deliveries.get(q.no)?.ok) : []
  const sent = rfqs.length - failed.length
  const okNow = deliveries?.get(r.no)?.ok === true
  const state = deliveries ? SEND_LABEL[okNow ? 'wysłane' : 'odrzucone'] : SEND_LABEL.utworzone
  // Bez wysyłki e-mailem przycisk jest widoczny, ale nieaktywny; po nieudanej wysyłce to „Wyślij ponownie”.
  const sendButton = okNow ? undefined : (
    <SendButton
      again={deliveries !== null}
      mail={deliveries !== null}
      busy={busy}
      describedBy="done-mail-off"
      onSend={async () => {
        if (!onResend) return
        setBusy(true)
        try {
          await onResend(r)
        } finally {
          setBusy(false)
        }
      }}
    />
  )

  return (
    <main className="stage done-stage">
      <section className="done" aria-labelledby="done-title">
        <div className="done-head">
          {!deliveries ? (
            <span className="okmark idle" aria-hidden="true">
              <svg viewBox="0 0 20 20" width="22" height="22">
                <path d="M3.5 5.5h13v9h-13zM3.5 5.5l6.5 5 6.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
              </svg>
            </span>
          ) : failed.length ? (
            <span className="okmark warn" aria-hidden="true">
              !
            </span>
          ) : (
            <span className="okmark" aria-hidden="true">
              <svg viewBox="0 0 20 20" width="22" height="22">
                <path d="M5 10.5l3.2 3.2L15 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          )}
          <div>
            <h1 id="done-title">
              {deliveries ? (
                sentTitle(rfqs, sent)
              ) : rfqs.length === 1 ? (
                <>
                  Zapytanie <span className="nowrap">{r.no}</span> utworzone, jeszcze nie wysłane
                </>
              ) : (
                `Utworzono ${plural(rfqs.length, 'zapytanie', 'zapytania', 'zapytań')}, jeszcze nie wysłane`
              )}
            </h1>
            {!deliveries ? (
              <p id="done-mail-off">
                Wysyłka e-mailem z aplikacji jest wyłączona, więc przycisk „Wyślij” jest nieaktywny. Pobierz ZIP i wyślij go na adres biura
                obsługi klienta{rfqs.length > 1 ? ' każdego producenta' : ' producenta'}. Zapytanie zostaje na liście „Moje zapytania”.
                Ostateczną ofertę prześle biuro obsługi klienta.
              </p>
            ) : sent ? (
              <p>
                Wiadomość z plikami XML i PDF wyszła na adres biura obsługi klienta{sent > 1 ? ' każdego producenta' : ''}. Odpowiedź biura trafi
                na adres {r.form.email.trim()} i do PartPark. Ostateczną ofertę prześle biuro obsługi klienta.
              </p>
            ) : (
              <p>Pliki zapytania są gotowe do pobrania. Ostateczną ofertę prześle biuro obsługi klienta.</p>
            )}
          </div>
        </div>
        {failed.map((q) => (
          <Alert key={q.no}>
            {q.producer.bok ? (
              <>
                {rfqs.length > 1 ? `${q.producer.name}: zapytanie` : 'Zapytanie'} nie zostało wysłane. Skontaktuj się z biurem obsługi klienta
                i wyślij zapytanie ofertowe na adres <b>{q.producer.bok}</b>: pobierz pliki PDF i XML poniżej.
                {reasonOf(deliveries?.get(q.no))}
              </>
            ) : (
              `${q.producer.name}: brak adresu biura obsługi klienta. Zapytaj administratora PartPark, dokąd wysłać zapytanie, i pobierz pliki poniżej.`
            )}
          </Alert>
        ))}
        {missingBok.length > 0 && (
          <Alert>
            {missingBok.join(', ')}: brak adresu biura obsługi klienta. Zapytaj administratora PartPark, dokąd wysłać zapytanie.
          </Alert>
        )}
        {rfqs.length > 1 && (
          <div className="seg-btns" role="group" aria-label="Zapytanie do producenta">
            {rfqs.map((q, i) => (
              <button key={q.no} type="button" aria-pressed={q === r} onClick={() => setIndex(i)}>
                {q.producer.name}
              </button>
            ))}
          </div>
        )}
        <RfqFiles r={r} state={state} send={sendButton} zipPrimary={!sendButton || deliveries === null} />
      </section>
    </main>
  )
}
