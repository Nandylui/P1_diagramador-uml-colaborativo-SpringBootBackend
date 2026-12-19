import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // host: true permite abrir la app desde el celular en la misma red (http://IP-del-PC:5173)
  server: { host: true },
})
