import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Dev server pinned (Dec 24, 2026, ClientApp restructure): the
  // shell always launches on 5173 — the origin the MVC app's
  // ReactShell CORS policy allows — and fails loudly instead of
  // drifting to 5181 when 5173 is taken (the drift caused the
  // Dec 24 evening CORS failure).
  server: { port: 5173, strictPort: true },
})
