import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { MSG } from '../lib/auth'
import { zl } from '../lib/catalog'
import { canSend, listRfqs, MAX_ATTEMPTS, OFFER_STATES, plural, SEND_LABEL, sendStored, setOfferStatus } from '../lib/rfq'
import type { Delivery, OfferState, RfqRow, SendState } from '../lib/rfq'
import { Alert } from '../ui'
import { RfqFiles, SendButton } from './Request'

const when = (d: Date) => d.toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' })
const sendTag = (s: SendState) => (s === 'wysłane' ? 'tag ok' : s === 'odrzucone' ? 'tag up' : s === 'utworzone' ? 'tag todo' : 'tag')
// Bursztyn znaczy w aplikacji „komplet”, więc „w przygotowaniu” zostaje neutralne; stan niesie słowo.
const offerTag = (s: OfferState | null) => (s === 'oferta wysłana' ? 'tag ok' : 'tag')
const offerText = (s: OfferState | null) => `producent: ${s ?? 'brak informacji'}`

/** Stan wysyłki w wierszu „Do” pod plikami: przy wysłanym zapytaniu z datą i godziną. */
const sendState = (row: RfqRow) => SEND_LABEL[row.send] + (row.sentAt ? ' ' + when(row.sentAt) : '')

/**
 * Wiersz listy: numer i data, kto, liczba pozycji i suma, stan wysyłki i status od producenta. Kliknięcie rozwija
 * pliki. `action` (przycisk „Wyślij”) i `note` (wynik wysyłki) stoją poza przyciskiem wiersza, więc widać je
 * bez rozwijania.
 */
function Item({
  row,
  who,
  open,
  onToggle,
  action,
  note,
  children,
}: {
  row: RfqRow
  who: string
  open: boolean
  onToggle: () => void
  action?: ReactNode
  note?: ReactNode
  children?: ReactNode
}) {
  const r = row.rfq
  return (
    <li className="rfq-item" data-open={open || undefined}>
      <div className="rfq-head">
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
        {action && <div className="rfq-act">{action}</div>}
      </div>
      {note}
      {open && (
        <div className="rfq-detail">
          {children}
          <RfqFiles r={r} state={sendState(row)} />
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

/** Wynik wysyłki z listy pod wierszem: potwierdzenie albo powód i co zrobić dalej. */
function SendNote({ result, row }: { result: Delivery | undefined; row: RfqRow }) {
  if (!result) return null
  if (result.ok)
    return (
      <p className="rfq-note ok" role="status">
        Wysłano na adres {result.to ?? row.rfq.producer.bok}.
      </p>
    )
  return (
    <div className="rfq-note">
      <Alert>
        Zapytanie nie zostało wysłane. {result.reason}{' '}
        {row.attempts < MAX_ATTEMPTS ? 'Spróbuj ponownie albo pobierz' : 'Pobierz'} ZIP i wyślij go na adres{' '}
        <b>{result.to ?? row.rfq.producer.bok ?? 'biura obsługi klienta'}</b>.
      </Alert>
    </div>
  )
}

/**
 * Lista zapytań klienta: każde utworzone zapytanie, stan wysyłki, przycisk „Wyślij” albo „Wyślij ponownie”
 * i status od producenta (SPEC: US13). Bez wysyłki e-mailem przycisk jest nieaktywny, a powód stoi nad listą.
 */
export function MyRequests({ userId, mail, onBack }: { userId: string; mail: boolean; onBack: () => void }) {
  const { rows, setRows, error } = useRows('user', userId)
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [results, setResults] = useState<Map<string, Delivery>>(new Map())
  const withStatus = rows?.filter((r) => r.offer).length ?? 0
  const unsent = rows?.filter((r) => r.send !== 'wysłane').length ?? 0

  async function sendOne(row: RfqRow) {
    setBusy(row.rfq.no)
    try {
      const result = await sendStored(row.rfq)
      setResults((m) => new Map(m).set(row.rfq.no, result))
      // Stan wysyłki, liczbę prób i adres BOK zna baza: lista czyta je po każdej próbie.
      setRows(await listRfqs({ user: userId }))
    } catch {
      setResults((m) => new Map(m).set(row.rfq.no, { ok: false, reason: 'Nie udało się połączyć z serwerem poczty.' }))
    } finally {
      setBusy(null)
    }
  }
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
          {!mail && rows?.some((r) => canSend(r)) && (
            <p className="rfq-mail-off" id="rfq-mail-off">
              Wysyłka e-mailem z aplikacji jest wyłączona, więc przycisk „Wyślij” jest nieaktywny. Zapytanie „nie wysłane” wyślij sam: kliknij
              je, pobierz ZIP i wyślij go na adres biura obsługi klienta.
            </p>
          )}
          {!rows && !error && <p className="empty">Wczytuję…</p>}
          {rows && !rows.length && <p className="empty">Nie masz jeszcze żadnego zapytania. Zaznacz części produktu i utwórz zapytanie.</p>}
          {rows && rows.length > 0 && (
            <ul className="rfq-list">
              {rows.map((row) => (
                <Item
                  key={row.rfq.no}
                  row={row}
                  who={row.rfq.producer.name}
                  open={open === row.rfq.no}
                  onToggle={() => setOpen((o) => (o === row.rfq.no ? null : row.rfq.no))}
                  action={
                    canSend(row) ? (
                      <SendButton
                        again={row.send !== 'utworzone'}
                        mail={mail}
                        busy={busy === row.rfq.no}
                        describedBy="rfq-mail-off"
                        onSend={() => sendOne(row)}
                      />
                    ) : row.send !== 'wysłane' && row.attempts >= MAX_ATTEMPTS ? (
                      <small className="rfq-limit">limit {MAX_ATTEMPTS} prób wyczerpany</small>
                    ) : undefined
                  }
                  note={<SendNote result={results.get(row.rfq.no)} row={row} />}
                />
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
          <small>
            nie wysłane: {unsent} · ze statusem od producenta: {withStatus}
          </small>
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
