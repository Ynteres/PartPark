import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { MSG } from '../lib/auth'
import { zl } from '../lib/catalog'
import { listRfqs, OFFER_STATES, plural, SEND_LABEL, setOfferStatus } from '../lib/rfq'
import type { OfferState, RfqRow, SendState } from '../lib/rfq'
import { Alert } from '../ui'
import { RfqFiles } from './Request'

const when = (d: Date) => d.toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' })
const sendTag = (s: SendState) => (s === 'wysłane' ? 'tag ok' : s === 'odrzucone' ? 'tag up' : 'tag')
// Bursztyn znaczy w aplikacji „komplet”, więc „w przygotowaniu” zostaje neutralne; stan niesie słowo.
const offerTag = (s: OfferState | null) => (s === 'oferta wysłana' ? 'tag ok' : 'tag')
const offerText = (s: OfferState | null) => `producent: ${s ?? 'brak informacji'}`

/** Wiersz listy: numer i data, kto, liczba pozycji i suma, stan wysyłki i status od producenta. Kliknięcie rozwija pliki. */
function Item({ row, who, open, onToggle, children }: { row: RfqRow; who: string; open: boolean; onToggle: () => void; children?: ReactNode }) {
  const r = row.rfq
  return (
    <li className="rfq-item" data-open={open || undefined}>
      <button type="button" className="rfq-row" aria-expanded={open} onClick={onToggle}>
        <span className="rfq-id">
          <code>{r.no}</code>
          <small>{when(r.date)}</small>
        </span>
        <span className="rfq-who">
          <b>{who}</b>
          <small>
            {plural(r.lines.length, 'pozycja', 'pozycje', 'pozycji')} · szacunkowo netto ok. {zl(r.total)}
          </small>
        </span>
        <span className="rfq-tags">
          <span className={sendTag(row.send)}>{SEND_LABEL[row.send]}</span>
          <span className={offerTag(row.offer)}>{offerText(row.offer)}</span>
        </span>
      </button>
      {open && (
        <div className="rfq-detail">
          {children}
          <RfqFiles r={r} state={SEND_LABEL[row.send]} />
        </div>
      )}
    </li>
  )
}

function useRows(kind: 'user' | 'producer', id: string) {
  const [rows, setRows] = useState<RfqRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    listRfqs(kind === 'user' ? { user: id } : { producer: id }).then(
      (r) => current && setRows(r),
      () => current && setError(MSG.dataFailed),
    )
    return () => {
      current = false
    }
  }, [kind, id])
  return { rows, setRows, error }
}

/** Lista zapytań klienta: każde utworzone zapytanie, stan wysyłki i status od producenta (SPEC: US13). */
export function MyRequests({ userId, onBack }: { userId: string; onBack: () => void }) {
  const { rows, error } = useRows('user', userId)
  const [open, setOpen] = useState<string | null>(null)
  const withStatus = rows?.filter((r) => r.offer).length ?? 0
  return (
    <>
      <main className="stage">
        <section className="rfqs">
          <h1>Moje zapytania</h1>
          <p className="lead">
            Zapytania ofertowe z tego konta, najnowsze na górze. Status od producenta ustawia producent; ostateczną ofertę prześle biuro obsługi
            klienta.
          </p>
          <Alert>{error}</Alert>
          {!rows && !error && <p className="empty">Wczytuję…</p>}
          {rows && !rows.length && <p className="empty">Nie masz jeszcze żadnego zapytania. Zaznacz części produktu i utwórz zapytanie.</p>}
          {rows && rows.length > 0 && (
            <ul className="rfq-list">
              {rows.map((row) => (
                <Item key={row.rfq.no} row={row} who={row.rfq.producer.name} open={open === row.rfq.no} onToggle={() => setOpen((o) => (o === row.rfq.no ? null : row.rfq.no))} />
              ))}
            </ul>
          )}
        </section>
      </main>
      <footer className="actbar" aria-label="Nawigacja">
        <button type="button" className="secondary" onClick={onBack}>
          ← Katalog
        </button>
        <p className="act-info">
          <b>Zapytania: {rows?.length ?? 0}</b>
          <small>ze statusem od producenta: {withStatus}</small>
        </p>
        <span />
      </footer>
    </>
  )
}

/** Status od producenta w rozwiniętym wierszu: lista wyboru, „Zapisz status” i potwierdzenie. */
function StatusEditor({ row, onSaved }: { row: RfqRow; onSaved: (s: OfferState | null) => void }) {
  const id = 'status-' + row.rfq.no
  const [choice, setChoice] = useState<string>(row.offer ?? '')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function save() {
    setBusy(true)
    setError(null)
    setDone(false)
    const next = (choice || null) as OfferState | null
    try {
      await setOfferStatus(row.rfq.no, next)
      onSaved(next)
      setDone(true)
    } catch {
      setError('Nie udało się zapisać statusu. Odśwież stronę i spróbuj ponownie.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="rfq-status">
      <label htmlFor={id}>Status zapytania dla klienta</label>
      <select
        id={id}
        value={choice}
        onChange={(e) => {
          setChoice(e.target.value)
          setDone(false)
        }}
      >
        <option value="">brak informacji</option>
        {OFFER_STATES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      <button type="button" className="secondary sm" disabled={busy || choice === (row.offer ?? '')} onClick={save}>
        {busy ? 'Zapisuję…' : 'Zapisz status'}
      </button>
      {done && (
        <span className="saved" role="status">
          Zapisano.
        </span>
      )}
      <Alert>{error}</Alert>
    </div>
  )
}

/** sBoM Studio · Zapytania: zapytania klientów do producenta konta i status, który zobaczy klient (SPEC: US14). */
export function ProducerRequests({ producerId, onBack }: { producerId: string; onBack: () => void }) {
  const { rows, setRows, error } = useRows('producer', producerId)
  const [open, setOpen] = useState<string | null>(null)
  const without = rows?.filter((r) => !r.offer).length ?? 0
  const saved = (no: string, offer: OfferState | null) =>
    setRows((list) => list && list.map((r) => (r.rfq.no === no ? { ...r, offer, offerAt: new Date() } : r)))
  return (
    <>
      <main className="stage">
        <section className="rfqs">
          <h1>sBoM Studio · Zapytania</h1>
          <p className="lead">
            Zapytania ofertowe klientów do Twojego producenta, najnowsze na górze. Status, który tu ustawisz, klient widzi na swojej liście zapytań.
          </p>
          <Alert>{error}</Alert>
          {!rows && !error && <p className="empty">Wczytuję…</p>}
          {rows && !rows.length && <p className="empty">Twój producent nie dostał jeszcze żadnego zapytania.</p>}
          {rows && rows.length > 0 && (
            <ul className="rfq-list">
              {rows.map((row) => (
                <Item
                  key={row.rfq.no}
                  row={row}
                  who={row.rfq.form.company || 'Klient bez nazwy firmy'}
                  open={open === row.rfq.no}
                  onToggle={() => setOpen((o) => (o === row.rfq.no ? null : row.rfq.no))}
                >
                  <StatusEditor row={row} onSaved={(s) => saved(row.rfq.no, s)} />
                </Item>
              ))}
            </ul>
          )}
        </section>
      </main>
      <footer className="actbar" aria-label="Nawigacja między etapami">
        <button type="button" className="secondary" onClick={onBack}>
          ← Repozytorium
        </button>
        <p className="act-info">
          <b>Zapytania: {rows?.length ?? 0}</b>
          <small>bez statusu: {without}</small>
        </p>
        <span />
      </footer>
    </>
  )
}
