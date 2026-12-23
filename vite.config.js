import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // GitHub Pages needs a repo subpath; Capacitor loads assets from the app root.
  base: process.env.CAPACITOR_BUILD === 'true' ? './' : '/dost-connect/'
})
