import wasmUrl from 'occt-import-js/dist/occt-import-js.wasm?url'
import type { Primitive } from './catalog'

/** Największy plik STEP, jaki przyjmuje import (SPEC, US7 K4). */
export const MAX_STEP_BYTES = 20 * 1024 * 1024
const MAX_PARTS = 500
/** Górna granica zakodowanych siatek całego modelu: tyle da się jeszcze zapisać w bazie i pobrać przy otwarciu modelu. */
const MAX_ENCODED = 12_000_000

export type ImportedPart = { key: string; name: string; explode: [number, number, number]; geometry: Primitive[] }
export class StepError extends Error {
  kind: 'engine' | 'unreadable' | 'too-many' | 'too-detailed'
  constructor(kind: StepError['kind']) {
    super(kind)
    this.kind = kind
  }
}

type OcctMesh = {
  name?: string
  color?: [number, number, number]
  attributes: { position: { array: ArrayLike<number> } }
  index: { array: ArrayLike<number> }
}
type Occt = { ReadStepFile: (content: Uint8Array, params: Record<string, unknown>) => { success: boolean; meshes?: OcctMesh[] } }

function base64(bytes: Uint8Array): string {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}
const r3 = (n: number) => Math.round(n * 1000) / 1000
// Biblioteka oddaje kolor w przestrzeni liniowej; model w bazie trzyma zwykły zapis #rrggbb.
const channel = (v: number) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055))
const hex = (c: [number, number, number] | undefined) =>
  c ? '#' + c.map((v) => Math.min(255, Math.max(0, channel(v))).toString(16).padStart(2, '0')).join('') : '#9aa3a8'

/**
 * Zamienia plik STEP na elementy modelu. Działa w przeglądarce właściciela produktu (WebAssembly, Open CASCADE):
 * plik nie wychodzi poza jego komputer, do bazy trafiają tylko siatki i nazwy elementów.
 * Model jest przeliczany na metry, obracany osią Z do góry na oś Y do góry i stawiany na podłożu.
 */
export async function convertStep(bytes: Uint8Array): Promise<ImportedPart[]> {
  let occt: Occt
  try {
    const init = (await import('occt-import-js')).default
    occt = (await init({ locateFile: () => wasmUrl })) as Occt
  } catch {
    throw new StepError('engine')
  }
  let result: ReturnType<Occt['ReadStepFile']>
  try {
    result = occt.ReadStepFile(bytes, { linearUnit: 'meter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.002, angularDeflection: 0.5 })
  } catch {
    throw new StepError('unreadable')
  }
  const meshes = (result.success ? (result.meshes ?? []) : []).filter((m) => m.attributes.position.array.length >= 9 && m.index.array.length >= 3)
  if (!meshes.length) throw new StepError('unreadable')
  if (meshes.length > MAX_PARTS) throw new StepError('too-many')

  // Oś Z w górę (CAD) → oś Y w górę (viewer): (x, y, z) → (x, z, −y).
  const turned = meshes.map((m) => {
    const src = m.attributes.position.array
    const pos = new Float32Array(src.length)
    const min = [Infinity, Infinity, Infinity]
    const max = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < src.length; i += 3) {
      const p = [src[i], src[i + 2], -src[i + 1]]
      for (let k = 0; k < 3; k++) {
        pos[i + k] = p[k]
        if (p[k] < min[k]) min[k] = p[k]
        if (p[k] > max[k]) max[k] = p[k]
      }
    }
    return { m, pos, min, max }
  })
  const lo = [0, 1, 2].map((k) => Math.min(...turned.map((t) => t.min[k])))
  const hi = [0, 1, 2].map((k) => Math.max(...turned.map((t) => t.max[k])))
  const diagonal = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])
  // Środek modelu nad środkiem sceny, spód na podłożu.
  const shift = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]
  const centre = [0, (hi[1] - lo[1]) / 2, 0]

  let encoded = 0
  return turned.map(({ m, pos, min, max }, n) => {
    const size = [0, 1, 2].map((k) => max[k] - min[k])
    const quantized = new Uint16Array(pos.length)
    for (let i = 0; i < pos.length; i++) {
      const k = i % 3
      quantized[i] = size[k] > 0 ? Math.round(((pos[i] - min[k]) / size[k]) * 65535) : 0
    }
    const wide = pos.length / 3 > 65535
    const index = wide ? Uint32Array.from(m.index.array) : Uint16Array.from(m.index.array)
    const v = base64(new Uint8Array(quantized.buffer))
    const i = base64(new Uint8Array(index.buffer))
    encoded += v.length + i.length
    if (encoded > MAX_ENCODED) throw new StepError('too-detailed')

    const origin = [0, 1, 2].map((k) => min[k] - shift[k])
    // Rozsunięcie: od środka modelu w stronę środka elementu; element leżący w środku jedzie w górę.
    const away = [0, 1, 2].map((k) => origin[k] + size[k] / 2 - centre[k])
    const distance = Math.hypot(away[0], away[1], away[2])
    const explode = distance > diagonal * 0.05 ? away.map((x) => r3(x * 0.9)) : [0, r3(diagonal * 0.2), 0]
    return {
      key: `e${n + 1}`,
      name: (m.name ?? '').trim() || `Element ${n + 1}`,
      explode: [explode[0], explode[1], explode[2]],
      geometry: [{ t: 'mesh', a: [...size.map((x) => Math.round(x * 1e5) / 1e5), wide ? 4 : 2], c: hex(m.color), p: [r3(origin[0]), r3(origin[1]), r3(origin[2])], v, i }],
    }
  })
}

/** Dzieli elementy na partie, żeby jedno wywołanie zapisu nie było zbyt duże. */
export function batches(parts: ImportedPart[], limit = 600_000): ImportedPart[][] {
  const out: ImportedPart[][] = [[]]
  let size = 0
  for (const part of parts) {
    const weight = (part.geometry[0].v?.length ?? 0) + (part.geometry[0].i?.length ?? 0) + 300
    if (size + weight > limit && out[out.length - 1].length) {
      out.push([])
      size = 0
    }
    out[out.length - 1].push(part)
    size += weight
  }
  return out
}
