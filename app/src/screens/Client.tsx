import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { MSG } from '../lib/auth'
import { datePl, kitOf, kitPartIds, kitSum, loadModel, loadProducts, summary, zl } from '../lib/catalog'
import type { Model, Part, Product, Selection } from '../lib/catalog'
import { Alert } from '../ui'

// Model 3D jest w osobnej paczce: przeglądarka pobiera ją dopiero po otwarciu produktu.
const Viewer = lazy(() => import('../viewer/Viewer'))

type Step = 'products' | 'parts'
type Pane = 'model' | 'list' | 'sel'

const STEPS: { id: Step | 'rfq' | 'done'; label: string }[] = [
  { id: 'products', label: 'Produkt' },
  { id: 'parts', label: 'Części' },
  { id: 'rfq', label: 'Zapytanie' },
  { id: 'done', label: 'Potwierdzenie' },
]

const sbom = (p: Product) =>
  p.sbomVersion && p.sbomDate ? `sBoM v${p.sbomVersion} · ${datePl(p.sbomDate)}` : ''

/** Ścieżka klienta. Zbudowane kroki: Produkt i Części. Zapytanie i Potwierdzenie dochodzą w następnym etapie. */
export function Client() {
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

  useEffect(() => {
    let current = true
    loadProducts().then(
      (p) => current && setProducts(p),
      () => current && setError(MSG.dataFailed),
    )
    return () => {
      current = false
    }
  }, [])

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
  }

  function remove(partId: string) {
    setSelection((s) => {
      const next = new Map(s)
      next.delete(partId)
      return next
    })
    if (last === partId) setLast(null)
    setKitOpen(false)
  }

  const current = STEPS.findIndex((s) => s.id === step)
  const shown = model && mine.length ? model.byId.get(last && mine.includes(last) ? last : mine[mine.length - 1]) : null
  const shownKit = model && shown ? kitOf(model, shown, selection) : []

  return (
    <>
      <nav className="stepper" aria-label="Etapy pracy">
        <ol>
          {STEPS.map((s, i) => {
            const built = s.id === 'products' || s.id === 'parts'
            const enabled = s.id === 'products' || (s.id === 'parts' && model !== null)
            return (
              <li key={s.id}>
                <button
                  type="button"
                  className="st"
                  aria-current={s.id === step ? 'step' : undefined}
                  disabled={!enabled}
                  title={built ? undefined : 'Ten etap dojdzie w następnej wersji aplikacji'}
                  onClick={() => built && setStep(s.id as Step)}
                >
                  <span className="st-n">{i + 1}</span>
                  <span className="st-l">{s.label}</span>
                </button>
              </li>
            )
          })}
        </ol>
        <p className="st-now">
          <b>
            Krok {current + 1} z {STEPS.length} · {STEPS[current].label}
          </b>
          {step === 'parts' && model ? ` · ${model.product.name}` : ''}
        </p>
        <p className="st-count" aria-live="polite">
          Zaznaczone: <b>{total.parts}</b>
        </p>
      </nav>

      {step === 'products' && (
        <main className="stage">
          <section>
            <h1>Katalog</h1>
            <p className="lead">Widzisz produkty, do których administrator PartPark nadał Ci dostęp.</p>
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

      <footer className="actbar" aria-label="Nawigacja między etapami">
        {step === 'parts' ? (
          <button type="button" className="secondary" onClick={() => setStep('products')}>
            ← Produkt
          </button>
        ) : (
          <span />
        )}
        {step === 'products' ? (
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
        ) : (
          <button
            type="button"
            className="primary"
            disabled
            title={
              total.parts
                ? 'Ekran zapytania ofertowego dojdzie w następnej wersji aplikacji'
                : 'Najpierw zaznacz co najmniej jedną część'
            }
          >
            Dalej: zapytanie
          </button>
        )}
      </footer>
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
