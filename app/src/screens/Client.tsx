import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { MSG } from '../lib/auth'
import { datePl, kitOf, kitPartIds, kitSum, loadModel, loadProducts, summary, zl } from '../lib/catalog'
import type { Model, Part, Product, Selection } from '../lib/catalog'
import { buildRfqs, createRfqs, emailOk, formFrom, groups, LimitError, loadDefaults, loadProducers, mailReady, missing, plural, REQUIRED, sendStored } from '../lib/rfq'
import type { Defaults, Delivery, ProducerInfo, Rfq, RfqForm } from '../lib/rfq'
import { Alert } from '../ui'
import { Confirmation, RequestStep } from './Request'
import type { RfqPane } from './Request'
import { MyRequests } from './RfqList'

// Model 3D jest w osobnej paczce: przeglądarka pobiera ją dopiero po otwarciu produktu.
const Viewer = lazy(() => import('../viewer/Viewer'))

// „Moje zapytania” nie jest krokiem ścieżki: ma osobną pozycję obok kroków.
type Step = 'products' | 'parts' | 'rfq' | 'done' | 'list'
type Pane = 'model' | 'list' | 'sel'

const STEPS: { id: Step; label: string }[] = [
  { id: 'products', label: 'Produkt' },
  { id: 'parts', label: 'Części' },
  { id: 'rfq', label: 'Zapytanie' },
  { id: 'done', label: 'Potwierdzenie' },
]

const sbom = (p: Product) =>
  p.sbomVersion && p.sbomDate ? `sBoM v${p.sbomVersion} · ${datePl(p.sbomDate)}` : ''

/**
 * Ścieżka klienta: Produkt → Części → Zapytanie → Potwierdzenie.
 * Zapytanie to pliki PDF i XML. Gdy wysyłka e-mailem jest włączona, wychodzą do BOK producenta
 * („Wyślij zapytanie ofertowe”); bez niej klient pobiera je i wysyła sam („Utwórz zapytanie ofertowe”).
 */
export function Client({ userId }: { userId: string }) {
  const [products, setProducts] = useState<Product[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState<Step>('products')
  const [openId, setOpenId] = useState<string | null>(null)
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [models, setModels] = useState<Map<string, Model>>(new Map())
  const [selection, setSelection] = useState<Selection>(new Map())
  const [last, setLast] = useState<string | null>(null)
  const [kitOpen, setKitOpen] = useState(false)
  const [exploded, setExploded] = useState(false)
  const [pane, setPane] = useState<Pane>('model')
  const [defaults, setDefaults] = useState<Defaults | null>(null)
  const [form, setForm] = useState<RfqForm | null>(null)
  const [producers, setProducers] = useState<Map<string, ProducerInfo>>(new Map())
  const [rfqs, setRfqs] = useState<Rfq[] | null>(null)
  const [rfqPane, setRfqPane] = useState<RfqPane>('items')
  const [formError, setFormError] = useState<string | null>(null)
  const [invalid, setInvalid] = useState<Set<string>>(new Set())
  const [mail, setMail] = useState(false)
  const [sending, setSending] = useState(false)
  const [deliveries, setDeliveries] = useState<Map<string, Delivery> | null>(null)

  useEffect(() => {
    let current = true
    loadProducts().then(
      (p) => current && setProducts(p),
      () => current && setError(MSG.dataFailed),
    )
    loadDefaults(userId).then((d) => current && setDefaults(d))
    mailReady().then((ready) => current && setMail(ready))
    return () => {
      current = false
    }
  }, [userId])

  // Producenci zaznaczonych części: nazwa i adres BOK do zapytania. Bez adresu zapytanie też powstaje.
  const producerIds = useMemo(
    () => [...new Set([...selection.values()].map((pid) => models.get(pid)?.product.producerId).filter((id): id is string => Boolean(id)))],
    [models, selection],
  )
  const toLoad = (step === 'rfq' || step === 'done' ? producerIds.filter((id) => !producers.has(id)) : []).join(',')
  useEffect(() => {
    if (!toLoad) return
    let current = true
    const ids = toLoad.split(',')
    const fallback = (id: string): ProducerInfo => {
      const p = [...models.values()].find((m) => m.product.producerId === id)?.product
      return { id, name: p?.producer ?? '', bok: null }
    }
    const put = (list: ProducerInfo[]) =>
      current &&
      setProducers((m) => {
        const next = new Map(m)
        for (const id of ids) next.set(id, list.find((p) => p.id === id) ?? fallback(id))
        return next
      })
    loadProducers(ids).then(put, () => put([]))
    return () => {
      current = false
    }
  }, [toLoad, models])

  const shownForm = form ?? formFrom(defaults)
  const list = useMemo(() => groups(models, selection, producers), [models, selection, producers])

  const model = openId ? (models.get(openId) ?? null) : null
  const total = useMemo(() => summary(models, selection), [models, selection])
  const kitIds = useMemo(() => (model ? kitPartIds(model, selection) : new Set<string>()), [model, selection])
  const mine = model ? [...selection.keys()].filter((id) => model.byId.has(id)) : []

  async function open(product: Product) {
    setError(null)
    if (!models.has(product.id)) {
      setLoadingId(product.id)
      try {
        const loaded = await loadModel(product)
        setModels((m) => new Map(m).set(product.id, loaded))
      } catch {
        setError(MSG.dataFailed)
        return
      } finally {
        setLoadingId(null)
      }
    }
    if (openId !== product.id) {
      setExploded(false)
      setKitOpen(false)
      setLast(null)
    }
    setOpenId(product.id)
    setPane('model')
    setStep('parts')
  }

  function toggle(partId: string) {
    if (!model) return
    const part = model.byId.get(partId)
    if (!part || !part.spare) return
    setSelection((s) => {
      const next = new Map(s)
      if (next.has(partId)) next.delete(partId)
      else next.set(partId, model.product.id)
      return next
    })
    setLast(selection.has(partId) ? null : partId)
    setKitOpen(false)
    setRfqs(null)
  }

  function remove(partId: string) {
    setSelection((s) => {
      const next = new Map(s)
      next.delete(partId)
      return next
    })
    if (last === partId) setLast(null)
    setKitOpen(false)
    setRfqs(null)
  }

  // Zmiana danych po utworzeniu zapytania unieważnia pliki: krok „Potwierdzenie” wraca do stanu „po utworzeniu”.
  function setField<K extends keyof RfqForm>(key: K, value: RfqForm[K]) {
    setForm((f) => ({ ...(f ?? formFrom(defaults)), [key]: value }))
    setRfqs(null)
    if (invalid.has(key)) {
      const next = new Set(invalid)
      next.delete(key)
      setInvalid(next)
    }
  }

  function toRequest() {
    setRfqPane('items')
    setStep('rfq')
  }

  async function create() {
    const empty = missing(shownForm)
    const bad = empty.length ? REQUIRED.filter(([, label]) => empty.includes(label)).map(([k]) => k as string) : emailOk(shownForm.email) ? [] : ['email']
    if (bad.length) {
      setFormError(empty.length ? `Uzupełnij pola: ${empty.join(', ')}.` : 'Wpisz poprawny adres e-mail.')
      setInvalid(new Set(bad))
      setRfqPane('form')
      requestAnimationFrame(() => document.getElementById('f-' + bad[0])?.focus())
      return
    }
    setFormError(null)
    setInvalid(new Set())
    setForm(shownForm)
    // Każde zapytanie trafia najpierw do bazy (lista „Moje zapytania”): numer i adres BOK nadaje baza.
    // Gdy wysyłka jest włączona, pliki z przeglądarki wychodzą przez funkcję na serwerze.
    setSending(true)
    try {
      const built = await createRfqs(buildRfqs(list, models, shownForm))
      if (!mail) {
        setDeliveries(null)
        setRfqs(built)
        setStep('done')
        return
      }
      const results = new Map<string, Delivery>()
      for (const r of built) {
        if (!r.producer.bok) {
          results.set(r.no, { ok: false, reason: 'Producent nie ma adresu biura obsługi klienta.' })
          continue
        }
        results.set(r.no, await sendStored(r))
      }
      setDeliveries(results)
      setRfqs(built)
      setStep('done')
    } catch (e) {
      setFormError(
        e instanceof LimitError
          ? 'Limit 20 zapytań na dobę jest wyczerpany. Spróbuj jutro albo napisz do biura obsługi klienta.'
          : mail
            ? 'Nie udało się wysłać zapytania. Sprawdź internet i spróbuj ponownie.'
            : 'Nie udało się utworzyć zapytania. Sprawdź internet i spróbuj ponownie.',
      )
      setRfqPane('form')
    } finally {
      setSending(false)
    }
  }

  // „Wyślij ponownie” na potwierdzeniu: ta sama wysyłka co w kroku 3; wynik zastępuje poprzedni,
  // a adres BOK bierze się z tego, na który funkcja wysłała wiadomość.
  async function resend(r: Rfq) {
    const result = await sendStored(r)
    setDeliveries((prev) => new Map(prev ?? []).set(r.no, result))
    if (result.to !== undefined) setRfqs((list) => list && list.map((q) => (q.no === r.no ? { ...q, producer: { ...q.producer, bok: result.to ?? null } } : q)))
  }

  // „Nowe zapytanie”: czyste zaznaczenie i formularz z danymi domyślnymi. Wczytane modele zostają.
  function startOver() {
    setSelection(new Map())
    setRfqs(null)
    setForm(null)
    setFormError(null)
    setInvalid(new Set())
    setLast(null)
    setKitOpen(false)
    setRfqPane('items')
    setStep('products')
  }

  const current = STEPS.findIndex((s) => s.id === step)
  const shown = model && mine.length ? model.byId.get(last && mine.includes(last) ? last : mine[mine.length - 1]) : null
  const shownKit = model && shown ? kitOf(model, shown, selection) : []

  return (
    <>
      <nav className="stepper" aria-label="Etapy pracy">
        <ol>
          {STEPS.map((s, i) => {
            const why =
              s.id === 'parts' && !model
                ? 'Najpierw wybierz produkt'
                : s.id === 'rfq' && !total.parts
                  ? 'Najpierw zaznacz co najmniej jedną część'
                  : s.id === 'done' && !rfqs
                    ? 'Najpierw utwórz zapytanie'
                    : null
            return (
              <li key={s.id}>
                <button
                  type="button"
                  className="st"
                  aria-current={s.id === step ? 'step' : undefined}
                  disabled={why !== null}
                  title={why ?? undefined}
                  onClick={() => (s.id === 'rfq' ? toRequest() : setStep(s.id))}
                >
                  <span className="st-n">{i + 1}</span>
                  <span className="st-l">{s.label}</span>
                </button>
              </li>
            )
          })}
        </ol>
        <button type="button" className="st" aria-label="Moje zapytania" aria-current={step === 'list' ? 'page' : undefined} onClick={() => setStep('list')}>
          <span className="st-n" aria-hidden="true">
            ≡
          </span>
          <span className="st-l">Moje zapytania</span>
        </button>
        <p className="st-now">
          <b>{step === 'list' ? 'Moje zapytania · status wysyłki i producenta' : `Krok ${current + 1} z ${STEPS.length} · ${STEPS[current].label}`}</b>
          {step === 'parts' && model ? ` · ${model.product.name}` : ''}
          {step === 'rfq' ? ` · szacunkowo netto ok. ${zl(total.net)}` : ''}
          {step === 'done' && rfqs ? ` · ${rfqs.map((r) => r.no).join(', ')}` : ''}
        </p>
        <p className="st-count" aria-live="polite">
          Zaznaczone: <b>{total.parts}</b>
        </p>
      </nav>

      {step === 'products' && (
        <main className="stage">
          <section>
            <h1>Katalog</h1>
            <p className="lead">Widzisz wszystkie produkty z opublikowaną wersją sBoM.</p>
            <Alert>{error}</Alert>
            {!products && !error && <p className="empty">Wczytuję…</p>}
            {products && !products.length && (
              <p className="empty">Nie masz jeszcze dostępu do żadnego produktu. Napisz do administratora PartPark.</p>
            )}
            {products && products.length > 0 && (
              <ul className="products pick">
                {products.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className="card-btn"
                      aria-current={p.id === openId ? 'true' : undefined}
                      disabled={loadingId !== null}
                      onClick={() => open(p)}
                    >
                      {p.thumbnail ? (
                        <img className="thumb" src={p.thumbnail} width={600} height={400} alt={`Model: ${p.name}. Wygenerowano przy pomocy AI.`} />
                      ) : (
                        <span className="thumb thumb-none" aria-hidden="true" />
                      )}
                      <b>{p.name}</b>
                      <span>{p.producer}</span>
                      <code>{p.code}</code>
                      <span>{loadingId === p.id ? 'Wczytuję model…' : sbom(p)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </main>
      )}

      {step === 'parts' && model && (
        <main className="config" data-pane={pane}>
          <div className="tabs" role="tablist" aria-label="Widok kroku Części">
            {(
              [
                ['model', 'Model'],
                ['list', 'Lista części'],
                ['sel', `Zaznaczone (${total.parts})`],
              ] as [Pane, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                className={`tab tab-${id}`}
                aria-selected={pane === id}
                onClick={() => setPane(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <section className="model-col" aria-label="Model serwisowy">
            <div className="model-head">
              <div>
                <b>{model.product.name}</b>
                <span>
                  {model.product.producer} · <code>{model.product.code}</code> · {sbom(model.product)}
                </span>
              </div>
              <button type="button" className="secondary" aria-pressed={exploded} onClick={() => setExploded((e) => !e)}>
                {exploded ? 'Złóż model' : 'Rozsuń części'}
              </button>
            </div>
            <Suspense fallback={<div className="viewer viewer-wait">Wczytuję model…</div>}>
              <Viewer model={model} selection={selection} kitIds={kitIds} exploded={exploded} onToggle={toggle} />
            </Suspense>
            <div className="selbar" role="status" aria-live="polite">
              {!shown && <p className="hint">Kliknij lub dotknij części, aby dodać ją do zapytania</p>}
              {shown && shown.index !== null && shown.price !== null && (
                <>
                  <div className="sb-main">
                    <span className="sb-dot" aria-hidden="true" />
                    <div className="sb-txt">
                      <b>{shown.name}</b>
                      <small>
                        <code>{shown.index}</code> · ok. {zl(shown.price)} ·{' '}
                        {shownKit.length ? `+ ${shownKit.length} poz. kompletu` : 'bez kompletu'}
                        {mine.length > 1 ? ` · zaznaczone tu: ${mine.length}` : ''}
                      </small>
                    </div>
                    <div className="sb-acts">
                      <button type="button" className="secondary sm" onClick={() => remove(shown.id)}>
                        Cofnij
                      </button>
                      {shownKit.length > 0 && (
                        <button
                          type="button"
                          className="secondary sm"
                          aria-expanded={kitOpen}
                          onClick={() => setKitOpen((o) => !o)}
                        >
                          Komplet
                        </button>
                      )}
                    </div>
                  </div>
                  {kitOpen && shownKit.length > 0 && (
                    <>
                      <ul className="sb-list">
                        {shownKit.map((k, i) => (
                          <li key={i} className={k.separate ? 'off' : undefined}>
                            <span>
                              {k.quantity} × {k.name}
                            </span>
                            <span className={`tag ${k.required && !k.separate ? 'req' : 'opt'}`}>
                              {k.separate ? 'zaznaczona osobno' : k.required ? 'wymagane' : 'zalecane'}
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className="sb-foot">Część z kompletem: ok. {zl(shown.price + kitSum(shownKit))}</p>
                    </>
                  )}
                </>
              )}
            </div>
          </section>

          <aside className="side">
            <div className="side-list" role="tabpanel" aria-label="Lista części">
              <PartList model={model} selection={selection} onToggle={toggle} />
            </div>
            <div className="side-sel" role="tabpanel" aria-label="Zaznaczone">
              <SelectedList models={models} selection={selection} onRemove={remove} />
            </div>
          </aside>
        </main>
      )}

      {step === 'rfq' && (
        <RequestStep
          list={list}
          net={total.net}
          indices={total.indices}
          form={shownForm}
          onField={setField}
          error={formError}
          invalid={invalid}
          pane={rfqPane}
          onPane={setRfqPane}
        />
      )}

      {step === 'done' && rfqs && <Confirmation rfqs={rfqs} deliveries={deliveries} onResend={resend} />}

      {step === 'list' && <MyRequests userId={userId} mail={mail} onBack={() => setStep('products')} />}

      {step !== 'list' && (
      <footer className="actbar" aria-label="Nawigacja między etapami">
        {step === 'parts' ? (
          <button type="button" className="secondary" onClick={() => setStep('products')}>
            ← Produkt
          </button>
        ) : step === 'rfq' ? (
          <button type="button" className="secondary" disabled={!model} onClick={() => setStep('parts')}>
            ← Części
          </button>
        ) : step === 'done' ? (
          <button type="button" className="secondary" onClick={toRequest}>
            ← Zapytanie
          </button>
        ) : (
          <span />
        )}
        {step === 'rfq' ? (
          <p className="act-info">
            <b>Szacunkowo netto ok. {zl(total.net)}</b>
            <small>
              {plural(total.indices, 'indeks', 'indeksy', 'indeksów')} · {plural(list.length, 'zapytanie', 'zapytania', 'zapytań')} · ceny
              poglądowe, to nie oferta
            </small>
          </p>
        ) : step === 'done' && rfqs ? (
          <p className="act-info">
            <b>{rfqs.length === 1 ? `Zapytanie ${rfqs[0].no}` : `Zapytania: ${rfqs.length}`}</b>
            <small>ostateczną ofertę prześle biuro obsługi klienta</small>
          </p>
        ) : step === 'products' ? (
          <p className="act-info">
            <b>Wybierz produkt z katalogu</b>
            <small>{model ? `otwarty: ${model.product.name}` : 'kliknij kartę produktu'}</small>
          </p>
        ) : total.parts ? (
          <p className="act-info">
            <b>
              Zaznaczone: {total.parts} · indeksy: {total.indices}
            </b>
            <small>szacunkowo netto ok. {zl(total.net)} · ceny poglądowe</small>
          </p>
        ) : (
          <p className="act-info">
            <b>Zaznacz uszkodzoną część</b>
            <small>na modelu albo na liście części</small>
          </p>
        )}
        {step === 'products' ? (
          <button
            type="button"
            className="primary"
            disabled={!model}
            title={model ? undefined : 'Najpierw wybierz produkt'}
            onClick={() => setStep('parts')}
          >
            Dalej: części
          </button>
        ) : step === 'parts' ? (
          <button
            type="button"
            className="primary"
            disabled={!total.parts}
            title={total.parts ? undefined : 'Najpierw zaznacz co najmniej jedną część'}
            onClick={toRequest}
          >
            Dalej: zapytanie
          </button>
        ) : step === 'rfq' ? (
          <button
            type="button"
            className="primary"
            disabled={!list.length || toLoad !== '' || sending}
            title={toLoad !== '' ? 'Wczytuję adresy producentów…' : undefined}
            onClick={create}
          >
            {sending ? (mail ? 'Wysyłam…' : 'Tworzę…') : mail ? 'Wyślij zapytanie ofertowe' : 'Utwórz zapytanie ofertowe'}
          </button>
        ) : (
          <button type="button" className="secondary act-main" onClick={startOver}>
            Nowe zapytanie
          </button>
        )}
      </footer>
      )}
    </>
  )
}

function PartList({ model, selection, onToggle }: { model: Model; selection: Selection; onToggle: (id: string) => void }) {
  const groups = new Map<string, Part[]>()
  for (const p of model.parts) {
    if (!p.spare) continue
    groups.set(p.group, [...(groups.get(p.group) ?? []), p])
  }
  return (
    <>
      {[...groups].map(([group, parts]) => (
        <section key={group} className="grp">
          <h2>{group}</h2>
          <ul>
            {parts.map((p) => (
              <li key={p.id}>
                <button type="button" className="prow" aria-pressed={selection.has(p.id)} onClick={() => onToggle(p.id)}>
                  <span className="prow-name">{p.name}</span>
                  <span className="prow-meta">
                    <code>{p.index}</code> · ok. {zl(p.price ?? 0)}
                    {p.kit.length ? ` · komplet ${p.kit.length}` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

function SelectedList({
  models,
  selection,
  onRemove,
}: {
  models: Map<string, Model>
  selection: Selection
  onRemove: (id: string) => void
}) {
  if (!selection.size) return <p className="empty">Nie zaznaczono jeszcze żadnej części.</p>
  return (
    <ul className="sel-list">
      {[...selection].map(([partId, productId]) => {
        const model = models.get(productId)
        const part = model?.byId.get(partId)
        if (!model || !part || part.index === null || part.price === null) return null
        const kit = kitOf(model, part, selection)
        const counted = kit.filter((k) => !k.separate).length
        return (
          <li key={partId}>
            <div>
              <b>{part.name}</b>
              <small>
                {model.product.name} · <code>{part.index}</code> · ok. {zl(part.price)}
              </small>
              <small>
                {counted ? `komplet: ${counted} poz. · razem ok. ${zl(part.price + kitSum(kit))}` : 'bez kompletu'}
              </small>
            </div>
            <button type="button" className="secondary sm" onClick={() => onRemove(partId)}>
              Usuń
            </button>
          </li>
        )
      })}
    </ul>
  )
}
