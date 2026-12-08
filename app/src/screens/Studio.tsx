import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { MSG } from '../lib/auth'
import { datePl, zl } from '../lib/catalog'
import type { Selection } from '../lib/catalog'
import { parsePrice } from '../lib/prices'
import { addServiceItem, blockers, clean, deleteDraftModel, describe, effective, loadRepository, loadWorkspace, publish, saveDraft, saveThumbnail, viewModel } from '../lib/studio'
import type { Change, Element, KitDraft, RepoRow, ServiceItem, StudioProduct, Workspace } from '../lib/studio'
import { Alert } from '../ui'
import { ImportStep } from './ImportStep'
import { Mail } from './Mail'
import { Prices } from './Prices'
import { ProducerRequests } from './RfqList'

const Viewer = lazy(() => import('../viewer/Viewer'))

// „Poczta” (adres BOK producenta) nie jest krokiem ścieżki: ma osobną pozycję obok kroków.
type Step = 'repo' | 'review' | 'publish' | 'prices' | 'mail' | 'requests'
type Pane = 'model' | 'list'
const STEPS = [
  { id: 'repo', label: 'Repozytorium' },
  { id: 'review', label: 'Przegląd' },
  { id: 'publish', label: 'Publikacja' },
  { id: 'prices', label: 'Cennik' },
] as const

const version = (p: StudioProduct) => (p.sbomVersion && p.sbomDate ? `sBoM v${p.sbomVersion} · ${datePl(p.sbomDate)}` : 'szkic')
const BAD_PRICE = 'Cena musi być liczbą, np. 129,50.'

/** Pola jednego elementu i jego komplet. Zmiany trafiają do wersji roboczej, nie do katalogu klientów. */
function Editor({
  el,
  all,
  services,
  producerId,
  onChange,
  onServiceAdded,
}: {
  el: Element
  all: Element[]
  services: ServiceItem[]
  producerId: string
  onChange: (patch: Change) => void
  onServiceAdded: (item: ServiceItem) => void
}) {
  const [name, setName] = useState(el.name)
  const [index, setIndex] = useState(el.index ?? '')
  const [price, setPrice] = useState(el.price === null ? '' : String(el.price).replace('.', ','))
  const [message, setMessage] = useState<string | null>(null)
  const [manual, setManual] = useState({ code: '', name: '', price: '' })
  const [adding, setAdding] = useState(false)

  const commitName = () => {
    const v = name.trim()
    if (!v) setName(el.name)
    else if (v !== el.name) onChange({ name: v })
  }
  const commitIndex = () => {
    const v = index.trim()
    if (v !== (el.index ?? '')) onChange({ index_code: v || null })
    return v
  }
  const commitPrice = () => {
    const n = parsePrice(price)
    if (n === undefined) {
      setMessage(BAD_PRICE)
      return false
    }
    if (n !== el.price) onChange({ price_net: n })
    setMessage(null)
    return true
  }
  const approve = () => {
    if (!commitIndex()) {
      setMessage('Najpierw wpisz indeks serwisowy tej części')
      return
    }
    if (commitPrice()) onChange({ is_spare: true })
  }

  const kit = el.kit
  const setKit = (next: KitDraft[]) => onChange({ kit: next })
  const label = (k: KitDraft) => {
    if (k.kit_part_id) return all.find((p) => p.id === k.kit_part_id)?.name ?? 'element modelu'
    const s = services.find((x) => x.id === k.service_item_id)
    return s ? `${s.code} · ${s.name}` : 'indeks serwisowy'
  }
  const freeParts = all.filter((p) => p.spare && p.id !== el.id && !kit.some((k) => k.kit_part_id === p.id))
  const freeServices = services.filter((s) => !kit.some((k) => k.service_item_id === s.id))

  async function addManual() {
    const code = manual.code.trim()
    const itemName = manual.name.trim()
    const n = parsePrice(manual.price)
    if (!code || !itemName || n === null || n === undefined) {
      setMessage('Podaj kod, nazwę i cenę indeksu. ' + BAD_PRICE)
      return
    }
    setAdding(true)
    setMessage(null)
    try {
      const item = await addServiceItem(producerId, code, itemName, n)
      onServiceAdded(item)
      setKit([...kit, { service_item_id: item.id, kit_part_id: null, quantity: 1, required: true }])
      setManual({ code: '', name: '', price: '' })
    } catch (e) {
      setMessage((e as { code?: string }).code === '23505' ? 'Taki indeks już istnieje. Wybierz go z listy.' : 'Nie udało się dodać indeksu. Spróbuj ponownie.')
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="ed">
      <div className="ed-grid">
        <div className="field ed-wide">
          <label htmlFor={`ed-name-${el.id}`}>Nazwa</label>
          <input id={`ed-name-${el.id}`} value={name} onChange={(e) => setName(e.target.value)} onBlur={commitName} />
        </div>
        <div className="field">
          <label htmlFor={`ed-index-${el.id}`}>Indeks serwisowy</label>
          <input id={`ed-index-${el.id}`} value={index} onChange={(e) => setIndex(e.target.value)} onBlur={commitIndex} autoCapitalize="characters" />
        </div>
        <div className="field">
          <label htmlFor={`ed-price-${el.id}`}>Cena poglądowa netto (zł)</label>
          <input id={`ed-price-${el.id}`} value={price} inputMode="decimal" onChange={(e) => setPrice(e.target.value)} onBlur={commitPrice} />
        </div>
      </div>
      <Alert>{message}</Alert>
      {el.spare ? (
        <>
          <h3>Komplet</h3>
          {kit.length ? (
            <ul className="kit">
              {kit.map((k, i) => (
                <li key={`${k.kit_part_id ?? k.service_item_id}`}>
                  <span className="kit-name">
                    {label(k)}
                    {k.kit_part_id && <span className="tag ok">element modelu</span>}
                  </span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    aria-label={`Ilość: ${label(k)}`}
                    value={k.quantity}
                    onChange={(e) => setKit(kit.map((x, j) => (j === i ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x)))}
                  />
                  <select
                    aria-label={`Rodzaj pozycji: ${label(k)}`}
                    value={k.required ? 'r' : 'o'}
                    onChange={(e) => setKit(kit.map((x, j) => (j === i ? { ...x, required: e.target.value === 'r' } : x)))}
                  >
                    <option value="r">wymagane</option>
                    <option value="o">zalecane</option>
                  </select>
                  <button type="button" className="link danger" onClick={() => setKit(kit.filter((_, j) => j !== i))}>
                    Usuń
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Ta część nie ma jeszcze elementów dodatkowych.</p>
          )}
          <select
            className="kit-add"
            aria-label="Dodaj pozycję do kompletu"
            value=""
            onChange={(e) => {
              const [kind, id] = e.target.value.split(':')
              if (id) setKit([...kit, { service_item_id: kind === 's' ? id : null, kit_part_id: kind === 'p' ? id : null, quantity: 1, required: true }])
            }}
          >
            <option value="">Dodaj pozycję do kompletu…</option>
            {freeParts.length > 0 && (
              <optgroup label="Elementy tego modelu">
                {freeParts.map((p) => (
                  <option key={p.id} value={`p:${p.id}`}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            )}
            {freeServices.length > 0 && (
              <optgroup label="Indeksy serwisowe">
                {freeServices.map((s) => (
                  <option key={s.id} value={`s:${s.id}`}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <details className="ed-manual">
            <summary>Dodaj indeks ręcznie</summary>
            <div className="ed-grid">
              <div className="field">
                <label htmlFor={`man-code-${el.id}`}>Kod indeksu</label>
                <input id={`man-code-${el.id}`} value={manual.code} onChange={(e) => setManual({ ...manual, code: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor={`man-price-${el.id}`}>Cena poglądowa netto (zł)</label>
                <input id={`man-price-${el.id}`} value={manual.price} inputMode="decimal" onChange={(e) => setManual({ ...manual, price: e.target.value })} />
              </div>
              <div className="field ed-wide">
                <label htmlFor={`man-name-${el.id}`}>Nazwa</label>
                <input id={`man-name-${el.id}`} value={manual.name} onChange={(e) => setManual({ ...manual, name: e.target.value })} />
              </div>
            </div>
            <button type="button" className="secondary sm" disabled={adding} onClick={addManual}>
              {adding ? 'Dodaję…' : 'Dodaj do kompletu'}
            </button>
          </details>
          <button type="button" className="link danger" onClick={() => onChange({ is_spare: false })}>
            Wyłącz z części zamiennych
          </button>
        </>
      ) : (
        <>
          <p className="hint">Element modelu. Klient go widzi, ale nie może go zaznaczyć.</p>
          <button type="button" className="primary ed-approve" onClick={approve}>
            Zatwierdź jako część zamienną
          </button>
        </>
      )}
    </div>
  )
}

/** sBoM Studio właściciela produktu: Repozytorium → Przegląd → Publikacja → Cennik. */
export function Studio({ producerId }: { producerId: string }) {
  const [rows, setRows] = useState<RepoRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState<Step>('repo')
  const [ws, setWs] = useState<Workspace | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [exploded, setExploded] = useState(false)
  const [pane, setPane] = useState<Pane>('model')
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const [busy, setBusy] = useState(false)
  const [published, setPublished] = useState<number | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const dirty = useRef(false)

  useEffect(() => {
    let current = true
    loadRepository(producerId).then(
      (r) => current && setRows(r),
      () => current && setError(MSG.dataFailed),
    )
    return () => {
      current = false
    }
  }, [producerId])

  // Wersja robocza zapisuje się sama, chwilę po ostatniej zmianie.
  useEffect(() => {
    if (!ws || !dirty.current) return
    const { id } = ws.product
    const { changes } = ws
    const timer = window.setTimeout(() => {
      dirty.current = false
      saveDraft(id, changes).then(
        () => setSaving('saved'),
        () => {
          dirty.current = true
          setSaving('failed')
        },
      )
    }, 400)
    return () => window.clearTimeout(timer)
  }, [ws])

  const model = useMemo(() => (ws ? viewModel(ws) : null), [ws])
  const all = useMemo(() => (ws ? ws.elements.map((el) => effective(el, ws.changes[el.id])) : []), [ws])
  const selection = useMemo<Selection>(() => new Map(openId && ws ? [[openId, ws.product.id]] : []), [openId, ws])
  const kitIds = useMemo(() => new Set(all.find((e) => e.id === openId)?.kit.flatMap((k) => (k.kit_part_id ? [k.kit_part_id] : [])) ?? []), [all, openId])

  async function open(product: StudioProduct) {
    setError(null)
    try {
      setWs(await loadWorkspace(product))
      setOpenId(null)
      setExploded(false)
      setPublished(null)
      setSaving('idle')
      setPane('model')
      setStep('review')
    } catch {
      setError(MSG.dataFailed)
    }
  }

  // Po imporcie: odśwież repozytorium i otwórz nowy szkic w przeglądzie.
  async function imported(productId: string) {
    try {
      const repo = await loadRepository(producerId)
      setRows(repo)
      const row = repo.find((r) => r.product.id === productId)
      if (row) await open(row.product)
    } catch {
      setError(MSG.dataFailed)
    }
  }

  async function removeDraft(productId: string) {
    setError(null)
    try {
      await deleteDraftModel(productId)
      if (ws?.product.id === productId) setWs(null)
      setRemoving(null)
      setRows(await loadRepository(producerId))
    } catch {
      setError('Nie udało się usunąć szkicu. Odśwież stronę i spróbuj ponownie.')
    }
  }

  function change(id: string, patch: Change) {
    dirty.current = true
    setSaving('saving')
    setPublished(null)
    setWs((w) => w && { ...w, changes: clean(w.elements, { ...w.changes, [id]: { ...w.changes[id], ...patch } }) })
  }

  async function doPublish() {
    if (!ws) return
    setBusy(true)
    setError(null)
    try {
      dirty.current = false
      await saveDraft(ws.product.id, ws.changes)
      const v = await publish(ws.product.id)
      // Miniatura do katalogu powstaje z modelu po każdej publikacji. Gdy się nie uda, katalog pokaże kartę bez obrazu.
      const parts = viewModel(ws).parts
      import('../viewer/thumbnail')
        .then(({ renderThumbnail }) => saveThumbnail(ws.product.id, renderThumbnail(parts)))
        .catch(() => undefined)
      const repo = await loadRepository(producerId)
      const product = repo.find((r) => r.product.id === ws.product.id)?.product ?? ws.product
      setRows(repo)
      setWs(await loadWorkspace(product))
      setSaving('idle')
      setPublished(v)
    } catch {
      setError(MSG.publishFailed)
    } finally {
      setBusy(false)
    }
  }

  const blocked = ws ? blockers(ws.elements, ws.changes) : []
  const changed = ws ? describe(ws.elements, ws.changes) : []
  const spare = all.filter((e) => e.spare).length
  const next = (ws?.product.sbomVersion ?? 0) + 1
  const whyNot = blocked.length
    ? 'Publikacja jest zablokowana: uzupełnij brakujące indeksy i ceny'
    : !spare
      ? 'Najpierw zatwierdź co najmniej jedną część zamienną'
      : !changed.length && ws?.product.sbomVersion
        ? 'Nie ma zmian do opublikowania'
        : null
  const current = STEPS.findIndex((s) => s.id === step)
  const groups = new Map<string, Element[]>()
  for (const e of all) groups.set(e.group, [...(groups.get(e.group) ?? []), e])
  const saveNote = saving === 'saving' ? 'zapisuję wersję roboczą…' : saving === 'saved' ? 'wersja robocza zapisana' : saving === 'failed' ? 'nie udało się zapisać wersji roboczej' : null

  return (
    <>
      <nav className="stepper" aria-label="Etapy pracy">
        <ol>
          {STEPS.map((s, i) => {
            const enabled = s.id === 'repo' || s.id === 'prices' || ws !== null
            return (
              <li key={s.id}>
                <button type="button" className="st" aria-current={s.id === step ? 'step' : undefined} disabled={!enabled} onClick={() => setStep(s.id)}>
                  <span className="st-n">{i + 1}</span>
                  <span className="st-l">{s.label}</span>
                </button>
              </li>
            )
          })}
        </ol>
        <button type="button" className="st" aria-label="Zapytania" aria-current={step === 'requests' ? 'page' : undefined} onClick={() => setStep('requests')}>
          <span className="st-n" aria-hidden="true">
            ≡
          </span>
          <span className="st-l">Zapytania</span>
        </button>
        <button type="button" className="st" aria-label="Poczta" aria-current={step === 'mail' ? 'page' : undefined} onClick={() => setStep('mail')}>
          <span className="st-n" aria-hidden="true">
            @
          </span>
          <span className="st-l">Poczta</span>
        </button>
        <p className="st-now">
          <b>
            {step === 'mail'
              ? 'Poczta · adres biura obsługi klienta'
              : step === 'requests'
                ? 'Zapytania · status dla klientów'
                : `Krok ${current + 1} z ${STEPS.length} · ${STEPS[current].label}`}
          </b>
          {(step === 'review' || step === 'publish') && ws ? ` · ${ws.product.name}` : ''}
        </p>
        <p className="st-count" aria-live="polite">
          Zmiany robocze: <b>{changed.length}</b>
        </p>
      </nav>

      {step === 'repo' && (
        <main className="stage">
          <section>
            <h1>sBoM Studio · Repozytorium</h1>
            <p className="lead">
              {rows?.[0] ? `Modele serwisowe producenta: ${rows[0].product.producer}. ` : ''}Otwórz model, żeby przejrzeć części i przygotować
              publikację. Zmiany zobaczą klienci dopiero po publikacji.
            </p>
            <Alert>{error}</Alert>
            {!rows && !error && <p className="empty">Wczytuję…</p>}
            {rows && !rows.length && <p className="empty">Twój producent nie ma jeszcze żadnego modelu.</p>}
            {rows && rows.length > 0 && (
              <ul className="repo">
                {rows.map((r) => {
                  const mine = ws?.product.id === r.product.id
                  const draft = mine ? changed.length > 0 : r.draft
                  const state = !r.product.sbomVersion ? 'szkic' : draft ? 'zmiany robocze' : 'opublikowany'
                  return (
                    <li key={r.product.id} data-state={state}>
                      <div className="repo-id">
                        <b>{r.product.name}</b>
                        <span>
                          <code>{r.product.code}</code> · części zamienne: {mine ? spare : r.spare} z {r.elements}
                        </span>
                      </div>
                      <span className="repo-ver">{version(mine && ws ? ws.product : r.product)}</span>
                      <span className={state === 'opublikowany' ? 'tag ok' : state === 'szkic' ? 'tag' : 'tag req'}>{state}</span>
                      <button type="button" className="secondary sm" onClick={() => (mine ? setStep('review') : open(r.product))}>
                        Otwórz
                      </button>
                      {state === 'szkic' && (
                        <div className="repo-del">
                          {removing === r.product.id ? (
                            <>
                              Usunąć szkic razem z elementami?{' '}
                              <button type="button" className="link danger" onClick={() => removeDraft(r.product.id)}>
                                Tak, usuń
                              </button>{' '}
                              <button type="button" className="link" onClick={() => setRemoving(null)}>
                                Zostaw
                              </button>
                            </>
                          ) : (
                            <button type="button" className="link danger" onClick={() => setRemoving(r.product.id)}>
                              Usuń szkic
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
          {rows && <ImportStep onDone={imported} />}
        </main>
      )}

      {step === 'prices' && <Prices producerId={producerId} onBack={() => setStep('repo')} />}

      {step === 'mail' && <Mail producerId={producerId} onBack={() => setStep('repo')} />}

      {step === 'requests' && <ProducerRequests producerId={producerId} onBack={() => setStep('repo')} />}

      {step === 'review' && ws && model && (
        <main className="config" data-pane={pane}>
          <div className="tabs" role="tablist" aria-label="Widok kroku Przegląd">
            {(
              [
                ['model', 'Model'],
                ['list', `Elementy (${all.length})`],
              ] as [Pane, string][]
            ).map(([id, label]) => (
              <button key={id} type="button" role="tab" className={`tab tab-${id}`} aria-selected={pane === id} onClick={() => setPane(id)}>
                {label}
              </button>
            ))}
          </div>
          <section className="model-col" aria-label="Model serwisowy">
            <div className="model-head">
              <div>
                <b>{ws.product.name}</b>
                <span>
                  {ws.product.producer} · <code>{ws.product.code}</code> · {changed.length ? 'wersja robocza' : version(ws.product)}
                </span>
              </div>
              <button type="button" className="secondary" aria-pressed={exploded} onClick={() => setExploded((e) => !e)}>
                {exploded ? 'Złóż model' : 'Rozsuń części'}
              </button>
            </div>
            <Suspense fallback={<div className="viewer viewer-wait">Wczytuję model…</div>}>
              <Viewer model={model} selection={selection} kitIds={kitIds} exploded={exploded} onToggle={(id) => setOpenId((o) => (o === id ? null : id))} />
            </Suspense>
          </section>
          <aside className="side">
            <div className="side-list" role="tabpanel" aria-label="Elementy modelu">
              {[...groups].map(([group, list]) => (
                <section key={group} className="grp">
                  <h2>{group}</h2>
                  <ul>
                    {list.map((e) => (
                      <li key={e.id} data-state={e.spare ? 'spare' : 'element'}>
                        <button type="button" className="prow" aria-expanded={openId === e.id} onClick={() => setOpenId((o) => (o === e.id ? null : e.id))}>
                          <span className="prow-name">{e.name}</span>
                          <span className="prow-meta">
                            {e.index ? <code>{e.index}</code> : 'bez indeksu'} · {e.price === null ? 'bez ceny' : `ok. ${zl(e.price)}`}
                            {e.spare && e.kit.length ? ` · komplet ${e.kit.length}` : ''}{' '}
                            <span className={e.spare ? 'tag ok' : 'tag'}>{e.spare ? 'część zamienna' : 'element modelu'}</span>
                            {ws.changes[e.id] && <span className="tag req">zmiana robocza</span>}
                          </span>
                        </button>
                        {openId === e.id && (
                          <Editor
                            el={e}
                            all={all}
                            services={ws.services}
                            producerId={ws.product.producerId}
                            onChange={(patch) => change(e.id, patch)}
                            onServiceAdded={(item) => setWs((w) => w && { ...w, services: [...w.services, item] })}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </aside>
        </main>
      )}

      {step === 'publish' && ws && (
        <main className="stage">
          <section>
            <h1>sBoM Studio · Publikacja</h1>
            <p className="lead">
              {ws.product.name} · {ws.product.sbomVersion && ws.product.sbomDate ? `u klientów: sBoM v${ws.product.sbomVersion} z ${datePl(ws.product.sbomDate)}` : 'szkic, jeszcze nieopublikowany'}
            </p>
            <Alert>{error}</Alert>
            {published !== null && (
              <p className="notice done" role="status">
                Opublikowano sBoM v{published}.
              </p>
            )}
            <dl className="tiles">
              <div>
                <dt>Części zamienne (trafią do klientów)</dt>
                <dd>{spare}</dd>
              </div>
              <div>
                <dt>Elementy modelu (widoczne, niewybieralne)</dt>
                <dd>{all.length - spare}</dd>
              </div>
              <div>
                <dt>Zmienione elementy</dt>
                <dd>{changed.length}</dd>
              </div>
            </dl>
            {blocked.length > 0 && (
              <div className="alert block" role="alert">
                <span className="alert-icon" aria-hidden="true">
                  !
                </span>
                <div>
                  <b>Publikacja jest zablokowana.</b>
                  <ul>
                    {blocked.map((b) => (
                      <li key={b.id}>
                        {b.name}: brakuje {b.missing}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
            <h2>Zmiany w tej publikacji</h2>
            {changed.length ? (
              <ul className="changes">
                {changed.map((c) => (
                  <li key={c.id}>
                    <b>{c.name}</b>
                    <span>{c.lines.join(' · ')}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty">Bez zmian względem opublikowanej wersji.</p>
            )}
            <p className="lead">Publikację zatwierdza właściciel produktu. Klienci zobaczą nową wersję od razu.</p>
          </section>
        </main>
      )}

      {step !== 'prices' && step !== 'mail' && step !== 'requests' && (
      <footer className="actbar" aria-label="Nawigacja między etapami">
        {step === 'repo' ? (
          <span />
        ) : (
          <button type="button" className="secondary" onClick={() => setStep(step === 'publish' ? 'review' : 'repo')}>
            {step === 'publish' ? '← Przegląd' : '← Repozytorium'}
          </button>
        )}
        <p className="act-info">
          <b>{ws ? `Otwarty model: ${ws.product.name}` : 'Otwórz model z repozytorium'}</b>
          <small>{ws ? [`zmienione elementy: ${changed.length}`, saveNote].filter(Boolean).join(' · ') : 'kliknij „Otwórz” przy modelu'}</small>
        </p>
        {step === 'publish' ? (
          <button type="button" className="primary" disabled={busy || whyNot !== null} title={whyNot ?? undefined} onClick={doPublish}>
            {busy ? 'Publikuję…' : `Opublikuj sBoM v${next}`}
          </button>
        ) : (
          <button
            type="button"
            className="primary"
            disabled={!ws}
            title={ws ? undefined : 'Najpierw otwórz model'}
            onClick={() => setStep(step === 'repo' ? 'review' : 'publish')}
          >
            {step === 'repo' ? 'Dalej: przegląd' : 'Dalej: publikacja'}
          </button>
        )}
      </footer>
      )}
    </>
  )
}
