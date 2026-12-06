declare module 'occt-import-js' {
  /** Biblioteka Open CASCADE w WebAssembly: odczyt plików STEP. */
  const init: (options?: { locateFile?: (name: string) => string }) => Promise<unknown>
  export default init
}
