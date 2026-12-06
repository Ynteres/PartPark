import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // Żaden plik nie jest wklejany do CSS jako „data:”, bo Content-Security-Policy pozwala na kroje tylko z własnej domeny.
    assetsInlineLimit: 0,
  },
})
