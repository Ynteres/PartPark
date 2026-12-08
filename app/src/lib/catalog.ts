import { supabase } from './supabase'

/**
 * Bryła, z której składa się element modelu. Wymiary w metrach. „tor” to pierścień, np. opona.
 * „mesh” to siatka z importu STEP: `p` to narożnik pudełka siatki, `a` to jego wymiary i szerokość indeksu (2 albo 4 bajty),
 * `v` to współrzędne wierzchołków zapisane w 16 bitach względem pudełka, `i` to indeksy trójkątów; oba w base64.
 */
export type Primitive = {
  t: 'box' | 'cyl' | 'sph' | 'tor' | 'mesh'
  a: number[]
  c: string
  p: [number, number, number]
  q?: [number, number, number, number]
  v?: string
  i?: string
}

export type KitRow = {
  kitPartId: string | null
  quantity: number
  required: boolean
  item: { code: string; name: string; price: number } | null
}

export type Part = {
  id: string
  key: string
  group: string
  name: string
  spare: boolean
  index: string | null
  price: number | null
  explode: [number, number, number]
  geometry: Primitive[]
  kit: KitRow[]
}

export type Product = {
  id: string
  code: string
  name: string
  producerId: string
  producer: string
  sbomVersion: number | null
  sbomDate: string | null
  /** Miniatura do katalogu (obraz w adresie data:), z napisem o AI. Brak, dopóki producent jej nie zapisze. */
  thumbnail?: string | null
}

export type Model = { product: Product; parts: Part[]; byId: Map<string, Part> }

/** Zaznaczenie: klucz to identyfikator części, wartość to identyfikator produktu. Kolejność = kolejność klikania. */
export type Selection = Map<string, string>

type ProductRow = {
  id: string
  code: string
  name: string
  producer_id: string
  sbom_version: number | null
  sbom_published_on: string | null
  thumbnail: string | null
  producers: { name: string } | null
}

/**
 * Katalog klienta: tylko produkty z opublikowaną wersją sBoM. Konto może mieć też rolę producenta albo administratora
 * i widzieć przez nią szkice, więc katalog pyta wprost o produkty opublikowane.
 */
export async function loadProducts(): Promise<Product[]> {
  const { data, error } = await supabase
    .from('products')
    .select('id, code, name, producer_id, sbom_version, sbom_published_on, thumbnail, producers(name)')
    .not('sbom_version', 'is', null)
    .order('name')
  if (error) throw error
  return (data as unknown as ProductRow[]).map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    producerId: p.producer_id,
    producer: p.producers?.name ?? '',
    sbomVersion: p.sbom_version,
    sbomDate: p.sbom_published_on,
    thumbnail: p.thumbnail,
  }))
}

type PartRow = {
  id: string
  key: string
  group_name: string
  name: string
  is_spare: boolean
  index_code: string | null
  price_net: number | null
  explode: number[]
  geometry: Primitive[]
  kit: {
    kit_part_id: string | null
    quantity: number
    required: boolean
    sort_order: number
    item: { code: string; name: string; price_net: number } | null
  }[]
}

/** Części, komplety i kształt modelu jednego produktu. Baza zwraca je tylko temu, kto ma dostęp do produktu. */
export async function loadModel(product: Product): Promise<Model> {
  const { data, error } = await supabase
    .from('parts')
    .select(
      'id, key, group_name, name, is_spare, index_code, price_net, explode, geometry, ' +
        'kit:part_kit_items!part_kit_items_part_id_fkey(kit_part_id, quantity, required, sort_order, ' +
        'item:service_items(code, name, price_net))',
    )
    .eq('product_id', product.id)
    .order('sort_order')
  if (error) throw error
  const parts = (data as unknown as PartRow[]).map<Part>((r) => ({
    id: r.id,
    key: r.key,
    group: r.group_name,
    name: r.name,
    spare: r.is_spare,
    index: r.index_code,
    price: r.price_net === null ? null : Number(r.price_net),
    explode: [r.explode[0], r.explode[1], r.explode[2]],
    geometry: r.geometry,
    kit: [...r.kit]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((k) => ({
        kitPartId: k.kit_part_id,
        quantity: Number(k.quantity),
        required: k.required,
        item: k.item ? { code: k.item.code, name: k.item.name, price: Number(k.item.price_net) } : null,
      })),
  }))
  return { product, parts, byId: new Map(parts.map((p) => [p.id, p])) }
}

export const zl = (n: number) => n.toLocaleString('pl-PL', { style: 'currency', currency: 'PLN' })

export const datePl = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('pl-PL')

/** Nazwa bez numeru egzemplarza i strony, np. „Koło sterujące Ø180 poliuretan #1” → bez „#1”. */
export const shortName = (n: string) =>
  n.replace(/ #\d+$/, '').replace(/,? (lewy|prawy|lewa|prawa|stanowisko \d)$/, '')

export type KitLine = {
  code: string
  name: string
  price: number
  quantity: number
  required: boolean
  /** Element kompletu jest częścią modelu i został zaznaczony osobno: nie liczy się drugi raz. */
  separate: boolean
  partId: string | null
}

/** Pozycje kompletu jednej części. */
export function kitOf(model: Model, part: Part, selection: Selection): KitLine[] {
  const out: KitLine[] = []
  for (const k of part.kit) {
    if (k.kitPartId) {
      const p = model.byId.get(k.kitPartId)
      if (!p || !p.spare || p.index === null || p.price === null) continue
      out.push({
        code: p.index,
        name: p.name,
        price: p.price,
        quantity: k.quantity,
        required: k.required,
        separate: selection.has(p.id),
        partId: p.id,
      })
    } else if (k.item) {
      out.push({ ...k.item, quantity: k.quantity, required: k.required, separate: false, partId: null })
    }
  }
  return out
}

export const kitSum = (kit: KitLine[]) =>
  kit.reduce((s, k) => (k.separate ? s : s + k.price * k.quantity), 0)

/** Elementy modelu, które należą do kompletów zaznaczonych części, a same nie są zaznaczone. */
export function kitPartIds(model: Model, selection: Selection): Set<string> {
  const out = new Set<string>()
  for (const id of selection.keys()) {
    const part = model.byId.get(id)
    if (!part) continue
    for (const k of kitOf(model, part, selection)) if (k.partId && !k.separate) out.add(k.partId)
  }
  return out
}

/** Podsumowanie zaznaczenia ze wszystkich otwartych produktów: liczba części, różnych indeksów i suma poglądowa. */
export function summary(models: Map<string, Model>, selection: Selection) {
  const indices = new Set<string>()
  let net = 0
  let parts = 0
  for (const [partId, productId] of selection) {
    const model = models.get(productId)
    const part = model?.byId.get(partId)
    if (!model || !part || part.index === null || part.price === null) continue
    parts += 1
    net += part.price
    indices.add(model.product.producer + '|' + part.index)
    for (const k of kitOf(model, part, selection)) {
      if (k.separate) continue
      net += k.price * k.quantity
      indices.add(model.product.producer + '|' + k.code)
    }
  }
  return { parts, indices: indices.size, net }
}
