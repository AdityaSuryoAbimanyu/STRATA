import react from '@vitejs/plugin-react'
import dataManifest from './vite-plugin-data-manifest.js';
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), dataManifest()],
  worker: { format: 'es' }
})

