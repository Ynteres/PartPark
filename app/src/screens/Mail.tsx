import { useEffect, useState } from 'react'
import { MSG } from '../lib/auth'
import { loadMail, saveMail } from '../lib/poczta'
import type { MailInfo } from '../lib/poczta'
import { emailOk } from '../lib/rfq'
import { Alert } from '../ui'

/** Sekcja „Poczta” w sBoM Studio: jedno pole z adresem BOK producenta, „Zapisz” i potwierdzenie zapisu. */
export function Mail({ producerId, onBack }: { producerId: string; onBack: () => void }) {
  const [info, setInfo] = useState<MailInfo | null>(null)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    loadMail(producerId).then(
      (m) => {
        if (!current) return
        setInfo(m)
        setValue(m.bok ?? '')
      },
      () => current && setError(MSG.dataFailed),
    )
    return () => {
      current = false
    }
  }, [producerId])

  const next = value.trim()
  const unchanged = next === (info?.bok ?? '')

  async function save() {
    setDone(null)
    if (!emailOk(next)) {
      setInvalid(true)
      setError('Wpisz poprawny adres e-mail, np. bok@firma.example.')
      document.getElementById('bok')?.focus()
      return
    }
    setInvalid(false)
    setError(null)
    setBusy(true)
    try {
      const bok = await saveMail(producerId, next)
      setInfo((m) => (m ? { ...m, bok } : m))
      setValue(bok)
      setDone('Zapisano adres BOK.')
    } catch {
      setError('Nie udało się zapisać adresu. Odśwież stronę i spróbuj ponownie.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <main className="stage">
        <section className="mail">
          <h1>sBoM Studio · Poczta</h1>
          <p className="lead">
            {info ? `Producent: ${info.name}. ` : ''}Na adres biura obsługi klienta (BOK) trafiają zapytania ofertowe klientów. Wiadomości wysyła
            PartPark z konta pocztowego platformy, a klient widzi ten adres na ekranie „Potwierdzenie”.
          </p>
          <Alert id="bok-error">{error}</Alert>
          {done && (
            <p className="notice done" role="status">
              {done}
            </p>
          )}
          {!info && !error && <p className="empty">Wczytuję…</p>}
          {info && (
            <form
              id="bok-form"
              className="fields"
              noValidate
              onSubmit={(e) => {
                e.preventDefault()
                save()
              }}
            >
              <label className="wide" htmlFor="bok">
                <span>Adres biura obsługi klienta</span>
                <input
                  id="bok"
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  maxLength={200}
                  aria-invalid={invalid || undefined}
                  aria-describedby={invalid ? 'bok-error' : undefined}
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value)
                    setDone(null)
                  }}
                />
              </label>
            </form>
          )}
        </section>
      </main>
      <footer className="actbar" aria-label="Nawigacja między etapami">
        <button type="button" className="secondary" onClick={onBack}>
          ← Repozytorium
        </button>
        <p className="act-info">
          <b>Adres BOK: {info?.bok ?? 'nie jest ustawiony'}</b>
          <small>zmiana obowiązuje od następnego zapytania</small>
        </p>
        <button type="submit" form="bok-form" className="primary" disabled={!info || busy || unchanged} title={unchanged ? 'Adres się nie zmienił' : undefined}>
          {busy ? 'Zapisuję…' : 'Zapisz'}
        </button>
      </footer>
    </>
  )
}
