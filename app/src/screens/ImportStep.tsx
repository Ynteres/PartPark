import { useState } from 'react'
import type { ChangeEvent } from 'react'
import { batches, convertStep, MAX_STEP_BYTES, StepError } from '../lib/step'
import { deleteDraftModel, importModel, importParts } from '../lib/studio'
import { Alert } from '../ui'

const STEP_MESSAGE: Record<StepError['kind'], string> = {
  engine: 'Nie udało się wczytać konwertera plików STEP. Sprawdź połączenie z internetem i spróbuj ponownie.',
  unreadable: 'Nie udało się odczytać pliku STEP: plik jest uszkodzony albo nie zawiera brył.',
  'too-many': 'Model ma ponad 500 elementów. Import przyjmuje do 500 elementów.',
  'too-detailed': 'Model jest zbyt szczegółowy, żeby zapisać go w bazie. Uprość go w programie CAD i spróbuj ponownie.',
}

/** Nowy model z pliku STEP. Plik zamienia się na model w przeglądarce; do bazy trafia szkic produktu. */
export function ImportStep({ onDone }: { onDone: (productId: string) => void }) {
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [log, setLog] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setLog([])
    if (!name.trim() || !code.trim()) {
      setError('Najpierw wpisz nazwę i kod produktu.')
      return
    }
    if (file.size > MAX_STEP_BYTES) {
      setError(`Plik ma ${(file.size / 1024 / 1024).toFixed(1).replace('.', ',')} MB. Import przyjmuje pliki STEP do 20 MB.`)
      return
    }
    setBusy(true)
    setError(null)
    const step = (text: string) => setLog((l) => [...l, text])
    let created: string | null = null
    try {
      step('Wczytuję plik.')
      const bytes = new Uint8Array(await file.arrayBuffer())
      step('Zamieniam bryły na model. Przy dużym pliku trwa to do kilku minut.')
      // Chwila oddechu dla przeglądarki, żeby zdążyła pokazać krok przed ciężkim liczeniem.
      await new Promise((r) => window.setTimeout(r, 50))
      const parts = await convertStep(bytes)
      step(`Elementów w modelu: ${parts.length}. Zapisuję szkic.`)
      created = await importModel(code.trim(), name.trim())
      for (const batch of batches(parts)) await importParts(created, batch)
      step('Gotowe. Otwieram przegląd.')
      setName('')
      setCode('')
      onDone(created)
    } catch (err) {
      // Szkic bez elementów byłby śmieciem w repozytorium.
      if (created) await deleteDraftModel(created).catch(() => undefined)
      if (err instanceof StepError) setError(STEP_MESSAGE[err.kind])
      else if ((err as { code?: string }).code === '23505') setError('Produkt o tym kodzie już istnieje. Podaj inny kod.')
      else setError('Nie udało się zapisać modelu. Spróbuj ponownie.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="import" aria-label="Nowy model z pliku STEP">
      <h2>Nowy model z pliku STEP</h2>
      <p className="lead">
        Plik do 20 MB. Model powstaje jako szkic: klienci zobaczą go dopiero, gdy zatwierdzisz części i opublikujesz wersję 1.
      </p>
      <div className="ed-grid">
        <div className="field">
          <label htmlFor="imp-name">Nazwa produktu</label>
          <input id="imp-name" value={name} maxLength={120} disabled={busy} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="imp-code">Kod produktu</label>
          <input id="imp-code" value={code} maxLength={40} disabled={busy} onChange={(e) => setCode(e.target.value)} />
        </div>
      </div>
      <label className="secondary sm file-btn" aria-disabled={busy || undefined}>
        {busy ? 'Importuję…' : 'Importuj STEP'}
        <input type="file" accept=".step,.stp" className="visually-hidden" disabled={busy} onChange={pick} />
      </label>
      {log.length > 0 && (
        <ol className="import-log" aria-live="polite">
          {log.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ol>
      )}
      <Alert>{error}</Alert>
    </section>
  )
}
