import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

/** Skrót SHA-256 pliku dist/occt-import-js.js z wersji 0.0.23, dla której sprawdzono podmiany poniżej. */
const OCCT_SHA256 = '3fb44ce11d00611f9b3f3c5775d520ebab48930c1f08279b7b1316f05f0d3379'
/**
 * Dwa miejsca, w których biblioteka (Emscripten, embind) składa funkcję z tekstu przez `new Function`.
 * Zamienniki robią to samo zwykłym kodem: przeliczają argumenty, wołają funkcję, zwalniają pamięć, oddają wynik.
 */
const OCCT_SWAPS = [
  {
    // Wywołanie funkcji C++ z JavaScriptu. Kolejność w `wired`: funkcja docelowa, obiekt `this` metody klasy (gdy jest), argumenty.
    from: 'let[args,invokerFnBody]=createJsInvoker(',
    to: 'var invokerFn=newFunc(Function,args)(...closureArgs);',
    put:
      'var invokerFn=function(...jsArgs){var dtors=needsDestructorStack?[]:null;var wired=[cppTargetFunc];' +
      'if(isClassMethodFunc){wired.push(argTypes[1].toWireType(dtors,this))}' +
      'for(var i=2;i<argCount;++i){wired.push(argTypes[i].toWireType(dtors,jsArgs[i-2]))}' +
      'var rv=cppInvokerFunc(...wired);' +
      'if(needsDestructorStack){runDestructors(dtors)}else{for(var i=isClassMethodFunc?1:2;i<argCount;++i){var dtor=argTypes[i].destructorFunction;if(dtor!==null){dtor(wired[isClassMethodFunc?i:i-1])}}}' +
      'if(returns){return argTypes[0].fromWireType(rv)}};',
  },
  {
    // Wywołanie funkcji albo konstruktora JavaScriptu z C++ (kind 1 = konstruktor).
    from: 'var functionBody=`return function (obj, func, destructorsRef, args) {',
    to: 'var invokerFunction=newFunc(Function,params)(...args);',
    put:
      'var invokerFunction=(obj,func,destructorsRef,args)=>{var argN=new Array(argCount);var offset=0;' +
      'for(var i=0;i<argCount;++i){argN[i]=types[i].readValueFromPointer(args+offset);offset+=types[i].argPackAdvance}' +
      'var rv=kind===1?Reflect.construct(func,argN):func.apply(obj,argN);' +
      'if(!retType.isVoid){return emval_returnValue(retType,destructorsRef,rv)}};',
  },
]

/**
 * Biblioteka occt-import-js (import plików STEP) składa funkcje z tekstu przez `new Function`.
 * Content-Security-Policy aplikacji tego zabrania i tak ma zostać: 'unsafe-eval' pozwalałoby wykonać wstrzyknięty tekst jako kod.
 * Wtyczka podmienia te fragmenty przy budowaniu. Budowanie przerywa się, gdy plik biblioteki jest inny niż sprawdzony,
 * czyli po zmianie wersji biblioteki trzeba przejrzeć podmiany od nowa i wpisać nowy skrót.
 * Biblioteka i Open CASCADE mają licencję LGPL-2.1, więc aplikacja podaje teksty obu licencji pod adresem /licenses/.
 */
function occtWithoutEval(): Plugin {
  let patched = false
  return {
    name: 'partpark-occt-without-eval',
    enforce: 'pre',
    apply: 'build',
    transform(code, id) {
      if (!id.replaceAll('\\', '/').includes('/occt-import-js/dist/occt-import-js.js')) return null
      if (createHash('sha256').update(code).digest('hex') !== OCCT_SHA256)
        this.error('occt-import-js: plik biblioteki jest inny niż sprawdzony. Przejrzyj podmiany w vite.config.ts (occtWithoutEval).')
      let out = code
      for (const swap of OCCT_SWAPS) {
        const a = out.indexOf(swap.from)
        const b = out.indexOf(swap.to, a)
        if (a < 0 || b < 0 || out.indexOf(swap.from, a + 1) >= 0) this.error('occt-import-js: nie ma fragmentu ' + swap.to)
        out = out.slice(0, a) + swap.put + out.slice(b + swap.to.length)
      }
      if (out.includes('newFunc(Function')) this.error('occt-import-js: został fragment z `new Function`.')
      patched = true
      return { code: out, map: null }
    },
    buildEnd() {
      if (!patched) this.error('occt-import-js nie przeszedł przez wtyczkę occtWithoutEval.')
    },
    generateBundle() {
      for (const name of ['license.occt-import-js.txt', 'license.occt.txt'])
        this.emitFile({
          type: 'asset',
          fileName: 'licenses/' + name,
          source: readFileSync(fileURLToPath(new URL('./node_modules/occt-import-js/dist/' + name, import.meta.url))),
        })
    },
  }
}

// https://vite.dev/config/
/** Teksty licencji bibliotek i kroju pliku PDF zapytania, podawane pod adresem /licenses/ obok licencji konwertera STEP. */
function pdfLicenses(): Plugin {
  const files: [string, string][] = [
    ['license.jspdf.txt', './node_modules/jspdf/LICENSE'],
    ['license.fflate.txt', './node_modules/fflate/LICENSE'],
    ['license.dejavu.txt', './src/fonts/LICENSE-DejaVu.txt'],
  ]
  return {
    name: 'partpark-pdf-licenses',
    apply: 'build',
    generateBundle() {
      for (const [name, from] of files)
        this.emitFile({ type: 'asset', fileName: 'licenses/' + name, source: readFileSync(fileURLToPath(new URL(from, import.meta.url))) })
    },
  }
}

// jsPDF (plik PDF zapytania) wczytuje te biblioteki tylko dla funkcji, których aplikacja nie używa.
const JSPDF_UNUSED = ['html2canvas', 'dompurify', 'canvg']

export default defineConfig({
  plugins: [occtWithoutEval(), pdfLicenses(), react()],
  resolve: {
    alias: JSPDF_UNUSED.map((name) => ({ find: new RegExp(`^${name}$`), replacement: fileURLToPath(new URL('./src/lib/jspdfBezDodatkow.ts', import.meta.url)) })),
  },
  build: {
    // Żaden plik nie jest wklejany do CSS jako „data:”, bo Content-Security-Policy pozwala na kroje tylko z własnej domeny.
    assetsInlineLimit: 0,
  },
})
