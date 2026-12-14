import react from '@vitejs/plugin-react'
import dataManifest from './vite-plugin-data-manifest.js';
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  // Saat build untuk GitHub Pages, aplikasi berada di /STRATA/.
  // Saat pengembangan (npm run dev), tetap di akar: localhost:5173/
  base: command === 'build' ? '/STRATA/' : '/',
  plugins: [react(), dataManifest()],
  worker: { format: 'es' }
}))