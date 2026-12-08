import { jsPDF } from 'jspdf'
import { DISCLAIMER, datePl, pdfZl, urgency } from './rfq'
import type { Rfq } from './rfq'

// Plik PDF zapytania. Moduł jest w osobnej paczce: przeglądarka pobiera go dopiero przy pierwszym pobraniu pliku.
// Krój DejaVu Sans (podzbiór z polskimi znakami, licencja w src/fonts/LICENSE-DejaVu.txt) jest osadzony w pliku,
// więc PDF wygląda tak samo w każdej przeglądarce i programie.
const REGULAR = new URL('../fonts/DejaVuSans-pdf.ttf', import.meta.url).href
const BOLD = new URL('../fonts/DejaVuSans-Bold-pdf.ttf', import.meta.url).href

async function base64(url: string) {
  const res = await fetch(url)
  if (!res.ok) throw new Error('Nie udało się wczytać kroju PDF: ' + res.status)
  const bytes = new Uint8Array(await res.arrayBuffer())
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

let fonts: Promise<[string, string]> | null = null
function loadFonts() {
  fonts ??= Promise.all([base64(REGULAR), base64(BOLD)]).catch((e: unknown) => {
    fonts = null
    throw e
  })
  return fonts
}

/** Układ jak w prototypie: tytuł i numer, zamawiający i adresat, tabela pozycji, suma, zastrzeżenie. Format A4, mm. */
export async function rfqPdf(r: Rfq): Promise<Uint8Array> {
  const [regular, bold] = await loadFonts()
  const d = new jsPDF({ unit: 'mm', format: 'a4' })
  d.addFileToVFS('dv.ttf', regular)
  d.addFont('dv.ttf', 'dv', 'normal')
  d.addFileToVFS('dvb.ttf', bold)
  d.addFont('dvb.ttf', 'dv', 'bold')
  d.setProperties({ title: `Zapytanie ofertowe ${r.no}`, subject: `Zapytanie ofertowe do: ${r.producer.name}`, creator: 'PartPark' })
  d.setLanguage('pl')
  const f = r.form
  const L = 15
  const R = 195
  const B = () => d.setFont('dv', 'bold')
  const N = () => d.setFont('dv', 'normal')
  let y = 20

  B()
  d.setFontSize(17)
  d.text('Zapytanie ofertowe', L, y)
  N()
  d.setFontSize(10)
  d.text(r.no, R, y, { align: 'right' })
  y += 7
  d.setFontSize(8.5)
  d.setTextColor(90)
  d.text(`Data: ${datePl(r.date)}  ·  Pilność: ${urgency(f)}${f.install ? '  ·  z wyceną wymiany przez serwis' : ''}`, L, y)
  d.setTextColor(0)
  y += 9

  const block = (x: number, title: string, rows: (string | false)[]) => {
    let yy = y
    B()
    d.setFontSize(9)
    d.text(title, x, yy)
    N()
    yy += 5
    for (const t of rows) {
      if (!t) continue
      const ls = d.splitTextToSize(t, 82) as string[]
      d.text(ls, x, yy)
      yy += ls.length * 4.3
    }
    return yy
  }
  const y1 = block(L, 'Zamawiający', [f.company, 'NIP ' + f.nip, f.person, `${f.email} · ${f.phone}`, 'Dostawa: ' + f.site, Boolean(f.serial) && 'Nr seryjny: ' + f.serial])
  const y2 = block(110, 'Adresat', [r.producer.name, 'Biuro obsługi klienta', r.producer.bok ?? 'adres nie jest ustawiony'])
  y = Math.max(y1, y2) + 6

  const head = () => {
    d.setFillColor(236, 239, 234)
    d.rect(L, y - 4.5, R - L, 6.5, 'F')
    B()
    d.setFontSize(7.5)
    d.text('Lp.', L + 1.5, y)
    d.text('Indeks', L + 10, y)
    d.text('Nazwa', L + 48, y)
    d.text('Ilość', 141, y, { align: 'right' })
    d.text('Cena pogl. netto', 170, y, { align: 'right' })
    d.text('Wartość pogl.', R - 1.5, y, { align: 'right' })
    N()
    y += 6.5
  }
  head()
  d.setFontSize(8)
  for (const l of r.lines) {
    const kit = l.type === 'kit'
    const nm = d.splitTextToSize(kit ? `${l.name} (komplet do poz. ${l.parent})` : l.name, kit ? 66 : 70) as string[]
    const sub = kit ? [] : (d.splitTextToSize(`${l.product.name} · sBoM v${l.product.sbomVersion ?? '–'}`, 70) as string[])
    const h = (nm.length + sub.length) * 3.9 + 2.6
    if (y + h > 278) {
      d.addPage()
      y = 20
      head()
      d.setFontSize(8)
    }
    d.setTextColor(kit ? 95 : 0)
    d.text(String(l.n), L + 1.5, y)
    d.text(l.code, L + 10, y)
    if (kit) N()
    else B()
    d.text(nm, L + 48 + (kit ? 3 : 0), y)
    N()
    if (sub.length) {
      d.setTextColor(95)
      d.text(sub, L + 48, y + nm.length * 3.9)
    }
    d.setTextColor(kit ? 95 : 0)
    d.text(String(l.qty), 141, y, { align: 'right' })
    d.text(pdfZl(l.price), 170, y, { align: 'right' })
    d.text(pdfZl(l.price * l.qty), R - 1.5, y, { align: 'right' })
    y += h
    d.setDrawColor(215)
    d.line(L, y - 3.2, R, y - 3.2)
  }
  d.setTextColor(0)
  if (y > 262) {
    d.addPage()
    y = 20
  }
  y += 3
  B()
  d.setFontSize(10.5)
  d.text('Szacunkowa wartość netto: ' + pdfZl(r.total), R - 1.5, y, { align: 'right' })
  N()
  y += 8
  d.setFontSize(8.5)
  if (f.notes) {
    const ls = d.splitTextToSize('Uwagi: ' + f.notes, R - L) as string[]
    d.text(ls, L, y)
    y += ls.length * 4.2 + 3
  }
  d.setTextColor(95)
  d.text(d.splitTextToSize(DISCLAIMER, R - L) as string[], L, y)
  d.setFontSize(7.5)
  d.text('Utworzono w PartPark. Plik XML zawiera te same dane w formacie do importu.', L, 289)
  return new Uint8Array(d.output('arraybuffer'))
}
