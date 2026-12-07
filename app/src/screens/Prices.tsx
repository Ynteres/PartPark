import { useEffect, useState } from 'react'
import type { ChangeEvent } from 'react'
import { MSG } from '../lib/auth'
import { datePl, zl } from '../lib/catalog'
import { change, loadPrices, parseCsv, parsePrice, publishPrices, toCsv, trend, trendLabel } from '../lib/prices'
import type { PriceData, Trend } from '../lib/prices'
import { Alert } from '../ui'

const money = (n: number | null) => (n === null ? 'brak' : `ok. ${zl(n)}`)
const tagClass = (t: Trend) => (t.kind === 'up' ? 'tag up' : t.kind === 'down' ? 'tag ok' : 'tag')

/** S4 Cennik: ceny poglądowe wszystkich indeksów producenta. Zmiany trafiają do klientów po „Opublikuj cennik”. */
export function Prices({ producerId, onBack }: { producerId: string; onBack: () => void }) {
  const [data, setData] = useState<PriceData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [problems, setProblems] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [openCode, setOpenCode] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    loadPrices(producerId).then(
      (d) => current && setData(d),
      () => current && setError(MSG.dataFailed),
    )
    return () => {
      current = false
    }
  }, [producerId])

  const rows = (data?.rows ?? []).map((r) => {
    const text = edits[r.code] ?? ''
    const next = text.trim() ? parsePrice(text) : null
    return { r, text, bad: next === undefined, next: next === undefined || next === null || next === r.price ? null : next }
  })
  const changes = rows.filter((x) => x.next !== null)
  const invalid = rows.filter((x) => x.bad).length
  const version = data?.version ?? null
  const trends = rows.map((x) => trend(x.r, version))
  const count = (kind: Trend['kind']) => trends.filter((t) => t.kind === kind).length
  const whyNot = invalid ? 'Popraw błędne ceny' : !changes.length ? 'Nie ma zmian cen do opublikowania' : null

  async function importCsv(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !data) return
    const parsed = parseCsv(await file.text(), new Set(data.rows.map((r) => r.code)))
    setEdits((old) => ({ ...old, ...parsed.prices }))
    setProblems(parsed.problems)
    setDone(null)
  }

  function downloadCsv() {
    if (!data) return
    const url = URL.createObjectURL(new Blob(['﻿' + toCsv(data.rows)], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'cennik-wzor.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  async function publish() {
    setBusy(true)
    setError(null)
    try {
      const v = await publishPrices(changes.map((x) => ({ code: x.r.code, price_net: x.next as number })))
      setData(await loadPrices(producerId))
      setEdits({})
      setProblems([])
      setDone(`Opublikowano cennik v${v}.`)
    } catch {
      setError(MSG.publishFailed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <main className="stage">
        <section>
          <h1>sBoM Studio · Cennik</h1>
          <p className="lead">
            {data
              ? `${version && data.date ? `Cennik v${version} · obowiązuje od ${datePl(data.date)}` : 'Cennik bez wersji: ceny pochodzą z publikacji sBoM'} · indeksów: ${data.rows.length} · ceny poglądowe netto w zł`
              : 'Ceny poglądowe części zamiennych i indeksów serwisowych.'}
          </p>
          <Alert>{error}</Alert>
          {done && (
            <p className="notice done" role="status">
              {done}
            </p>
          )}
          {!data && !error && <p className="empty">Wczytuję…</p>}
          {data && (
            <>
              <div className="price-tools">
                <label className="secondary sm file-btn">
                  Importuj CSV
                  <input type="file" accept=".csv,text/csv" className="visually-hidden" onChange={importCsv} />
                </label>
                <button type="button" className="secondary sm" onClick={downloadCsv}>
                  Pobierz wzór CSV
                </button>
                {Object.keys(edits).length > 0 && (
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      setEdits({})
                      setProblems([])
                    }}
                  >
                    Odrzuć zmiany
                  </button>
                )}
              </div>
              {problems.length > 0 && (
                <div className="alert block" role="alert">
                  <span className="alert-icon" aria-hidden="true">
                    !
                  </span>
                  <div>
                    <b>Do sprawdzenia w pliku CSV: {problems.length}.</b> Tych wierszy nie wczytałem.
                    <ul>
                      {problems.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
              {version !== null && (
                <dl className="tiles">
                  <div>
                    <dt>Wzrost w cenniku v{version}</dt>
                    <dd>{count('up')}</dd>
                  </div>
                  <div>
                    <dt>Stała</dt>
                    <dd>{count('same')}</dd>
                  </div>
                  <div>
                    <dt>Spadek</dt>
                    <dd>{count('down')}</dd>
                  </div>
                </dl>
              )}
              {!data.rows.length && <p className="empty">Cennik jest pusty: żadna część nie ma jeszcze indeksu.</p>}
              <ul className="prices">
                {rows.map(({ r, text, bad, next }, n) => {
                  const pending = next !== null ? change(r.price, next) : null
                  return (
                    <li key={r.code} data-code={r.code}>
                      <code>{r.code}</code>
                      <div className="price-name">
                        <b>{r.name}</b>
                        <span>{r.where}</span>
                      </div>
                      <span className="price-now">{money(r.price)}</span>
                      <input
                        aria-label={`Nowa cena: ${r.code}`}
                        aria-invalid={bad || undefined}
                        placeholder="nowa cena"
                        inputMode="decimal"
                        value={text}
                        onChange={(e) => {
                          setEdits((old) => ({ ...old, [r.code]: e.target.value }))
                          setDone(null)
                        }}
                      />
                      {pending ? <span className="tag req">będzie: {trendLabel(pending)}</span> : <span className={tagClass(trends[n])}>{trendLabel(trends[n])}</span>}
                      <button type="button" className="link" aria-expanded={openCode === r.code} onClick={() => setOpenCode((o) => (o === r.code ? null : r.code))}>
                        Historia
                      </button>
                      {openCode === r.code && (
                        <div className="price-history">
                          {r.history.length ? (
                            <ul>
                              {[...r.history].reverse().map((h) => (
                                <li key={h.version}>
                                  cennik v{h.version} · {datePl(h.date)} · {money(h.old)} → {money(h.now)} · {trendLabel(change(h.old, h.now))}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            'Ten indeks nie zmienił ceny w żadnej wersji cennika.'
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </section>
      </main>
      <footer className="actbar" aria-label="Nawigacja między etapami">
        <button type="button" className="secondary" onClick={onBack}>
          ← Repozytorium
        </button>
        <p className="act-info">
          <b>Zmienione ceny: {changes.length}</b>
          <small>{invalid ? `błędne ceny: ${invalid}` : 'klienci zobaczą nowe ceny po publikacji cennika'}</small>
        </p>
        <button type="button" className="primary" disabled={busy || whyNot !== null} title={whyNot ?? undefined} onClick={publish}>
          {busy ? 'Publikuję…' : `Opublikuj cennik v${(version ?? 0) + 1}`}
        </button>
      </footer>
    </>
  )
}
