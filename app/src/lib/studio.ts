import { zl } from './catalog'
import type { KitRow, Model, Part, Primitive, Product } from './catalog'
import { supabase } from './supabase'

/** Pozycja kompletu w wersji roboczej: indeks serwisowy albo inny element tego samego modelu. */
export type KitDraft = { service_item_id: string | null; kit_part_id: string | null; quantity: number; required: boolean }
/** Zmiana jednego elementu względem opublikowanej wersji. Brak pola znaczy „bez zmiany”. */
export type Change = { name?: string; is_spare?: boolean; index_code?: string | null; price_net?: number | null; kit?: KitDraft[] }
export type Changes = Record<string, Change>
export type ServiceItem = { id: string; code: string; name: string; price: number }
/** Element modelu w opublikowanej wersji. */
export type Element = {
  id: string
  key: string
  group: string
  name: string
  spare: boolean
  index: string | null
  price: number | null
  kit: KitDraft[]
  explode: [number, number, number]
  geometry: Primitive[]
}
export type StudioProduct = Product & { producerId: string }
export type RepoRow = { product: StudioProduct; elements: number; spare: number; draft: boolean }
export type Workspace = { product: StudioProduct; elements: Element[]; services: ServiceItem[]; changes: Changes }

type ProductRow = {
  id: string
  code: string
  name: string
  producer_id: string
  sbom_version: number | null
  sbom_published_on: string | null
  producers: { name: string } | null
}

/**
 * Modele producenta. Konto może mieć też inne role (klient, administrator) i widzieć przez nie cudze produkty,
 * więc repozytorium pyta wprost o produkty swojego producenta. Wersje robocze baza zwraca tylko własne.
 */
export async function loadRepository(producerId: string): Promise<RepoRow[]> {
  const [products, parts, drafts] = await Promise.all([
    supabase.from('products').select('id, code, name, producer_id, sbom_version, sbom_published_on, producers(name)').eq('producer_id', producerId).order('name'),
    // Elementy cudzych produktów (widoczne przez inną rolę konta) odpadają niżej, przy dopasowaniu do produktu.
    supabase.from('parts').select('product_id, is_spare'),
    supabase.from('sbom_drafts').select('product_id, changes'),
  ])
  if (products.error) throw products.error
  if (parts.error) throw parts.error
  if (drafts.error) throw drafts.error
  const withDraft = new Set(drafts.data.filter((d) => Object.keys(d.changes as Changes).length).map((d) => d.product_id as string))
  return (products.data as unknown as ProductRow[]).map((p) => {
    const own = parts.data.filter((x) => x.product_id === p.id)
    return {
      product: { id: p.id, code: p.code, name: p.name, producer: p.producers?.name ?? '', producerId: p.producer_id, sbomVersion: p.sbom_version, sbomDate: p.sbom_published_on },
      elements: own.length,
      spare: own.filter((x) => x.is_spare).length,
      draft: withDraft.has(p.id),
    }
  })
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
  kit: { service_item_id: string | null; kit_part_id: string | null; quantity: number; required: boolean; sort_order: number }[]
}

/** Opublikowany model, indeksy serwisowe producenta i wersja robocza jednego produktu. */
export async function loadWorkspace(product: StudioProduct): Promise<Workspace> {
  const [parts, services, draft] = await Promise.all([
    supabase
      .from('parts')
      .select(
        'id, key, group_name, name, is_spare, index_code, price_net, explode, geometry, ' +
          'kit:part_kit_items!part_kit_items_part_id_fkey(service_item_id, kit_part_id, quantity, required, sort_order)',
      )
      .eq('product_id', product.id)
      .order('sort_order'),
    supabase.from('service_items').select('id, code, name, price_net').eq('producer_id', product.producerId).order('code'),
    supabase.from('sbom_drafts').select('changes').eq('product_id', product.id),
  ])
  if (parts.error) throw parts.error
  if (services.error) throw services.error
  if (draft.error) throw draft.error
  const elements = (parts.data as unknown as PartRow[]).map<Element>((r) => ({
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
      .map((k) => ({ service_item_id: k.service_item_id, kit_part_id: k.kit_part_id, quantity: Number(k.quantity), required: k.required })),
  }))
  return {
    product,
    elements,
    services: services.data.map((s) => ({ id: s.id as string, code: s.code as string, name: s.name as string, price: Number(s.price_net) })),
    changes: clean(elements, (draft.data[0]?.changes as Changes | undefined) ?? {}),
  }
}

/** Zapisuje wersję roboczą. Pusta wersja robocza jest usuwana, żeby repozytorium nie pokazywało „zmian roboczych”. */
export async function saveDraft(productId: string, changes: Changes): Promise<void> {
  const result = Object.keys(changes).length
    ? await supabase.from('sbom_drafts').upsert({ product_id: productId, changes }, { onConflict: 'product_id' })
    : await supabase.from('sbom_drafts').delete().eq('product_id', productId)
  if (result.error) throw result.error
}

/** Przenosi wersję roboczą do katalogu klientów. Zwraca numer nowej wersji sBoM. */
export async function publish(productId: string): Promise<number> {
  const { data, error } = await supabase.rpc('publish_sbom', { p_product: productId })
  if (error) throw error
  return Number(data)
}

/** Miniatura produktu do katalogu. Baza przyjmie ją tylko od producenta tego produktu. */
export async function saveThumbnail(productId: string, thumbnail: string): Promise<void> {
  const { error } = await supabase.rpc('set_product_thumbnail', { p_product: productId, p_thumbnail: thumbnail })
  if (error) throw error
}

export async function addServiceItem(producerId: string, code: string, name: string, price: number): Promise<ServiceItem> {
  const { data, error } = await supabase
    .from('service_items')
    .insert({ producer_id: producerId, code, name, price_net: price })
    .select('id, code, name, price_net')
  if (error) throw error
  const row = data[0]
  return { id: row.id as string, code: row.code as string, name: row.name as string, price: Number(row.price_net) }
}

// Porównanie pole po polu: baza oddaje klucze JSON w innej kolejności, niż je zapisano.
/** Zakłada szkic produktu dla producenta zalogowanego konta. Zwraca identyfikator produktu. */
export async function importModel(code: string, name: string): Promise<string> {
  const { data, error } = await supabase.rpc('import_model', { p_code: code, p_name: name })
  if (error) throw error
  return data as string
}

/** Dopisuje elementy modelu do własnego szkicu. */
export async function importParts(productId: string, parts: unknown[]): Promise<void> {
  const { error } = await supabase.rpc('import_parts', { p_product: productId, p_parts: parts })
  if (error) throw error
}

/** Usuwa własny szkic, czyli model bez opublikowanej wersji. */
export async function deleteDraftModel(productId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_draft_model', { p_product: productId })
  if (error) throw error
}

const sameKit = (a: KitDraft[], b: KitDraft[]) =>
  a.length === b.length &&
  a.every((x, i) => x.service_item_id === b[i].service_item_id && x.kit_part_id === b[i].kit_part_id && x.quantity === b[i].quantity && x.required === b[i].required)

/** Element po nałożeniu wersji roboczej. */
export function effective(el: Element, change: Change | undefined): Element {
  if (!change) return el
  return {
    ...el,
    name: change.name ?? el.name,
    spare: change.is_spare ?? el.spare,
    index: 'index_code' in change ? (change.index_code ?? null) : el.index,
    price: 'price_net' in change ? (change.price_net ?? null) : el.price,
    kit: change.kit ?? el.kit,
  }
}

/** Usuwa z wersji roboczej pola równe opublikowanym i elementy, których już nie ma w modelu. */
export function clean(elements: Element[], changes: Changes): Changes {
  const out: Changes = {}
  for (const el of elements) {
    const c = changes[el.id]
    if (!c) continue
    const kept: Change = {}
    if (c.name !== undefined && c.name !== el.name) kept.name = c.name
    if (c.is_spare !== undefined && c.is_spare !== el.spare) kept.is_spare = c.is_spare
    if ('index_code' in c && (c.index_code ?? null) !== el.index) kept.index_code = c.index_code ?? null
    if ('price_net' in c && (c.price_net ?? null) !== el.price) kept.price_net = c.price_net ?? null
    if (c.kit && !sameKit(c.kit, el.kit)) kept.kit = c.kit
    if (Object.keys(kept).length) out[el.id] = kept
  }
  return out
}

export type Blocker = { id: string; name: string; missing: string }

/** Zatwierdzone części, które blokują publikację: bez indeksu albo bez ceny poglądowej (SPEC, US9 K3). */
export function blockers(elements: Element[], changes: Changes): Blocker[] {
  const out: Blocker[] = []
  for (const el of elements) {
    const e = effective(el, changes[el.id])
    if (!e.spare) continue
    const missing = [e.index ? null : 'indeksu serwisowego', e.price === null ? 'ceny poglądowej' : null].filter(Boolean)
    if (missing.length) out.push({ id: el.id, name: e.name, missing: missing.join(' i ') })
  }
  return out
}

const price = (n: number | null) => (n === null ? 'brak' : `ok. ${zl(n)}`)

/** Opis zmian do pokazania przed publikacją. */
export function describe(elements: Element[], changes: Changes): { id: string; name: string; lines: string[] }[] {
  return elements
    .filter((el) => changes[el.id])
    .map((el) => {
      const c = changes[el.id]
      const lines: string[] = []
      if (c.is_spare === true) lines.push('zatwierdzona jako część zamienna')
      if (c.is_spare === false) lines.push('wyłączona z części zamiennych')
      if (c.name !== undefined) lines.push(`nazwa: ${el.name} → ${c.name}`)
      if ('index_code' in c) lines.push(`indeks: ${el.index ?? 'brak'} → ${c.index_code ?? 'brak'}`)
      if ('price_net' in c) lines.push(`cena: ${price(el.price)} → ${price(c.price_net ?? null)}`)
      if (c.kit) lines.push(`komplet: ${el.kit.length} poz. → ${c.kit.length} poz.`)
      return { id: el.id, name: c.name ?? el.name, lines }
    })
}

/** Model dla viewera: każdy element da się kliknąć, a nazwy, indeksy i ceny są z wersji roboczej. */
export function viewModel(ws: Workspace): Model {
  const service = new Map(ws.services.map((s) => [s.id, s]))
  const parts = ws.elements.map<Part>((el) => {
    const e = effective(el, ws.changes[el.id])
    return {
      id: e.id,
      key: e.key,
      group: e.group,
      name: e.name,
      spare: true,
      index: e.index,
      price: e.price,
      explode: e.explode,
      geometry: e.geometry,
      kit: e.kit.map<KitRow>((k) => {
        const s = k.service_item_id ? service.get(k.service_item_id) : undefined
        return { kitPartId: k.kit_part_id, quantity: k.quantity, required: k.required, item: s ? { code: s.code, name: s.name, price: s.price } : null }
      }),
    }
  })
  return { product: ws.product, parts, byId: new Map(parts.map((p) => [p.id, p])) }
}
