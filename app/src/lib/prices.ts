import { supabase } from './supabase'

export type PriceHistory = { version: number; date: string; old: number | null; now: number }
/** Jeden indeks cennika: część zamienna albo indeks serwisowy producenta. */
export type PriceRow = { code: string; name: string; where: string; price: number | null; history: PriceHistory[] }
export type PriceData = { version: number | null; date: string | null; rows: PriceRow[] }
export type Trend = { kind: 'up' | 'down' | 'same' | 'new'; percent: number | null }

/** Kwota wpisana przez człowieka: przecinek albo kropka, spacje w tysiącach. `null` = puste, `undefined` = błąd. */
export function parsePrice(text: string): number | null | undefined {
  const t = text.trim().replace(/\s/g, '').replace(',', '.')
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined
}

/**
 * Cennik producenta. Konto może mieć też inne role i widzieć przez nie cudze części, więc cennik pyta wprost
 * o części i indeksy swojego producenta. Wersje cennika i historię cen baza zwraca tylko własne.
 */
export async function loadPrices(producerId: string): Promise<PriceData> {
  const [parts, services, lists, changes] = await Promise.all([
    supabase.from('parts').select('index_code, name, price_net, products!inner(name, producer_id)').eq('is_spare', true).eq('products.producer_id', producerId).order('index_code'),
    supabase.from('service_items').select('code, name, price_net').eq('producer_id', producerId).order('code'),
    supabase.from('price_lists').select('id, version, published_on').order('version'),
    supabase.from('price_changes').select('price_list_id, code, old_price, new_price'),
  ])
  for (const r of [parts, services, lists, changes]) if (r.error) throw r.error
  const rows = new Map<string, PriceRow>()
  for (const p of parts.data as unknown as { index_code: string | null; name: string; price_net: number | null; products: { name: string } | null }[]) {
    if (!p.index_code) continue
    const have = rows.get(p.index_code)
    const product = p.products?.name ?? ''
    if (have) have.where = have.where.includes(product) ? have.where : `${have.where}, ${product}`
    else rows.set(p.index_code, { code: p.index_code, name: p.name, where: product, price: p.price_net === null ? null : Number(p.price_net), history: [] })
  }
  for (const s of services.data ?? []) {
    const code = s.code as string
    if (!rows.has(code)) rows.set(code, { code, name: s.name as string, where: 'Indeks serwisowy', price: Number(s.price_net), history: [] })
  }
  const byList = new Map((lists.data ?? []).map((l) => [l.id as string, { version: l.version as number, date: l.published_on as string }]))
  for (const c of changes.data ?? []) {
    const list = byList.get(c.price_list_id as string)
    const row = rows.get(c.code as string)
    if (list && row) row.history.push({ ...list, old: c.old_price === null ? null : Number(c.old_price), now: Number(c.new_price) })
  }
  for (const row of rows.values()) row.history.sort((a, b) => a.version - b.version)
  const last = (lists.data ?? []).at(-1)
  return { version: last ? (last.version as number) : null, date: last ? (last.published_on as string) : null, rows: [...rows.values()] }
}

/** Publikuje nowe ceny. Zwraca numer nowej wersji cennika. */
export async function publishPrices(prices: { code: string; price_net: number }[]): Promise<number> {
  const { data, error } = await supabase.rpc('publish_prices', { p_prices: prices })
  if (error) throw error
  return Number(data)
}

export function change(old: number | null, now: number): Trend {
  if (old === null) return { kind: 'new', percent: null }
  if (now === old) return { kind: 'same', percent: 0 }
  return { kind: now > old ? 'up' : 'down', percent: old === 0 ? null : ((now - old) / old) * 100 }
}

/** Trend indeksu względem poprzedniej wersji cennika: liczy się tylko zmiana z ostatniej wersji. */
export function trend(row: PriceRow, version: number | null): Trend {
  const last = row.history.at(-1)
  if (!last || last.version !== version) return { kind: 'same', percent: 0 }
  return change(last.old, last.now)
}

export function trendLabel(t: Trend): string {
  const pct = t.percent === null ? '' : ` ${t.percent > 0 ? '+' : '−'}${Math.abs(t.percent).toLocaleString('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
  return t.kind === 'up' ? `wzrost${pct}` : t.kind === 'down' ? `spadek${pct}` : t.kind === 'new' ? 'nowa cena' : 'stała'
}

/** Wzór pliku CSV: wszystkie indeksy z obecnymi cenami. Średnik jako separator, przecinek dziesiętny. */
export function toCsv(rows: PriceRow[]): string {
  const cell = (s: string) => s.replaceAll(';', ',').replaceAll('\n', ' ')
  return ['indeks;nazwa;cena_netto', ...rows.map((r) => `${cell(r.code)};${cell(r.name)};${r.price === null ? '' : r.price.toFixed(2).replace('.', ',')}`)].join('\r\n') + '\r\n'
}

/**
 * Czyta plik CSV z cenami. Pierwsza kolumna to indeks, ostatnia to cena; wiersz nagłówka jest pomijany.
 * Zwraca ceny do wstawienia w pola oraz listę wierszy do sprawdzenia.
 */
export function parseCsv(text: string, known: Set<string>): { prices: Record<string, string>; problems: string[] } {
  const prices: Record<string, string> = {}
  const problems: string[] = []
  text
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .forEach((line, n) => {
      if (!line.trim()) return
      const cells = line.split(line.includes(';') ? ';' : ',').map((c) => c.trim().replace(/^"|"$/g, ''))
      const code = cells[0]
      const price = cells[cells.length - 1]
      if (n === 0 && /^(indeks|kod|code)/i.test(code)) return
      if (cells.length < 2 || !code) problems.push(`wiersz ${n + 1}: brak indeksu albo ceny`)
      else if (!known.has(code)) problems.push(`wiersz ${n + 1}: nieznany indeks ${code}`)
      else if (parsePrice(price) === undefined || parsePrice(price) === null) problems.push(`wiersz ${n + 1}: błędna cena „${price}” dla indeksu ${code}`)
      else prices[code] = price
    })
  return { prices, problems }
}
