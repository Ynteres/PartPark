import { useEffect, useRef, useState } from 'react'
import { kitOf, zl } from '../lib/catalog'
import type { Model, Selection } from '../lib/catalog'
import { ModelScene } from './scene'
import { AI_LABEL } from './thumbnail'

type Props = {
  model: Model
  selection: Selection
  kitIds: Set<string>
  exploded: boolean
  onToggle: (partId: string) => void
}

/** Model serwisowy produktu. Gdy przeglądarka nie ma WebGL, zostaje lista części obok. */
export default function Viewer({ model, selection, kitIds, exploded, onToggle }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const scene = useRef<ModelScene | null>(null)
  const toggle = useRef(onToggle)
  const [failed, setFailed] = useState(false)
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null)

  useEffect(() => {
    toggle.current = onToggle
  }, [onToggle])

  useEffect(() => {
    if (!box.current) return
    let created: ModelScene
    try {
      created = new ModelScene(box.current, {
        onPick: (id) => toggle.current(id),
        onHover: (id, x, y) => setHover(id ? { id, x, y } : null),
      })
    } catch {
      setFailed(true)
      return
    }
    scene.current = created
    if (import.meta.env.VITE_E2E) (window as unknown as { __viewer?: ModelScene }).__viewer = created
    return () => {
      created.dispose()
      scene.current = null
    }
  }, [])

  useEffect(() => {
    scene.current?.setModel(model.parts)
  }, [model])

  useEffect(() => {
    scene.current?.setExplode(exploded)
  }, [exploded, model])

  useEffect(() => {
    const selected = new Set<string>()
    for (const [partId, productId] of selection) if (productId === model.product.id) selected.add(partId)
    scene.current?.paint({ selected, kit: kitIds, hover: hover?.id ?? null })
  }, [selection, kitIds, hover, model])

  const part = hover ? model.byId.get(hover.id) : null
  const kit = part ? kitOf(model, part, selection).length : 0

  return (
    <div className="viewer" ref={box} data-ready={failed ? 'brak' : 'tak'}>
      {failed && <p className="viewer-msg">Ta przeglądarka nie obsługuje WebGL. Części wybierzesz z listy.</p>}
      {!failed && <span className="ai-mark">{AI_LABEL}</span>}
      {part && hover && part.index !== null && part.price !== null && (
        <div className="tip" style={{ left: hover.x, top: hover.y }}>
          <b>{part.name}</b>
          <span>
            <code>{part.index}</code> · ok. {zl(part.price)}
          </span>
          <span>
            {selection.has(part.id) ? 'Kliknij, aby odznaczyć' : 'Kliknij, aby zaznaczyć'}
            {kit ? ` · ${kit} poz. w komplecie` : ''}
          </span>
        </div>
      )}
    </div>
  )
}
