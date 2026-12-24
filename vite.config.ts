import { defineConfig, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'

const backendUrl = process.env.AMPLIFY_BACKEND_URL || 'http://localhost:3001'
const localBackend: ProxyOptions = {
  target: backendUrl,
  changeOrigin: true,
  configure: (proxy) => {
    proxy.on('proxyReq', (proxyReq, req) => {
      // The backend doesn't know the tailnet URL. Present same-origin requests from it as the
      // backend's own origin, which it always trusts; leave any other origin alone so the backend still rejects it.
      const { origin, host } = req.headers
      if (origin && host?.endsWith('.ts.net') && origin === `https://${host}`) {
        proxyReq.setHeader('origin', new URL(backendUrl).origin)
      }
    })
  },
}

// Amplify Gen 3 sets these for `local run` and every deployment. Both are safe
// in browser code (the publishable key only grants anon / the signed-in user;
// row level security protects the data).
export default defineConfig({
  plugins: [react()],
  server: {
    // Lets a phone open the dev server through `tailscale serve` (https://<machine>.<tailnet>.ts.net).
    allowedHosts: ['.ts.net'],
    proxy: {
      // `pnpm dev:api` runs the /api server (MCP endpoint) on 8787; deployed, Amplify routes /api to it.
      '/api': 'http://127.0.0.1:8787',
      // The local backend listens on localhost only, so other devices reach it through here (src/account/backend.ts).
      '/auth': localBackend,
      '/rest': localBackend,
    },
  },
  define: {
    'import.meta.env.AMPLIFY_BACKEND_URL': JSON.stringify(process.env.AMPLIFY_BACKEND_URL ?? ''),
    'import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY': JSON.stringify(
      process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? '',
    ),
  },
})
