import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import snippets from './snippets.js'

export default defineConfig({
  plugins: [react(), snippets()],
  base: '/live-player/',
})
