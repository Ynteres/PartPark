// Miniatury produktów z danych przykładowych (seed.sql i seed-rowery.sql) do pliku supabase/seed-miniatury.sql.
// Miniaturę rysuje ten sam kod co w aplikacji (src/viewer/thumbnail.ts), z napisem „Wygenerowano przy pomocy AI”.
// Uruchomienie z katalogu app: node tools/miniatury.mjs
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { chromium } from 'playwright'
import { build } from 'vite'

const APP = join(dirname(fileURLToPath(import.meta.url)), '..')
const SUPA = join(APP, '..', 'supabase')

// 1. Baza w pamięci z migracjami i danymi przykładowymi.
const db = new PGlite()
await db.exec(`
  create role anon nologin; create role authenticated nologin; create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
`)
for (const f of readdirSync(join(SUPA, 'migrations')).sort()) await db.exec(readFileSync(join(SUPA, 'migrations', f), 'utf8'))
for (const f of ['seed.sql', 'seed-rowery.sql']) await db.exec(readFileSync(join(SUPA, f), 'utf8'))
const products = (await db.query(`select id, code, name from public.products order by code`)).rows
for (const p of products) {
  p.parts = (
    await db.query(`select id, is_spare as spare, explode, geometry from public.parts where product_id = $1 order by sort_order`, [p.id])
  ).rows
}

// 2. Kod miniatury z aplikacji jako jeden skrypt dla przeglądarki.
const out = mkdtempSync(join(tmpdir(), 'miniatury-'))
await build({
  root: APP,
  logLevel: 'error',
  configFile: false,
  build: {
    outDir: out,
    emptyOutDir: true,
    lib: { entry: join(APP, 'src/viewer/thumbnail.ts'), name: 'Miniatura', formats: ['iife'], fileName: () => 'miniatura.js' },
  },
})
const script = readFileSync(join(out, 'miniatura.js'), 'utf8')
rmSync(out, { recursive: true, force: true })

// 3. Rysowanie w Chromium (WebGL), jedna miniatura na produkt.
const browser = await chromium.launch()
const page = await browser.newPage()
await page.setContent('<!doctype html><html><body></body></html>')
await page.addScriptTag({ content: script })
const lines = [
  '-- Miniatury produktów z danych przykładowych: obraz z modelu 3D z napisem „Wygenerowano przy pomocy AI”.',
  '-- Plik tworzy narzędzie app/tools/miniatury.mjs (ten sam kod co w aplikacji). Wykonuje się po seed.sql i seed-rowery.sql.',
  '-- Produkt, którego nie ma w bazie, jest pomijany.',
]
for (const p of products) {
  const url = await page.evaluate((parts) => window.Miniatura.renderThumbnail(parts), p.parts)
  if (!/^data:image\/(webp|jpeg);base64,/.test(url)) throw new Error('Zła miniatura: ' + p.code)
  lines.push(`update public.products set thumbnail = '${url}' where code = '${p.code}';`)
  console.log(`${p.code}: ${Math.round(url.length / 1024)} kB (${p.name})`)
}
await browser.close()
writeFileSync(join(SUPA, 'seed-miniatury.sql'), lines.join('\n') + '\n')
console.log('Zapisano supabase/seed-miniatury.sql')
