import { defineConfig, type Plugin, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'

const backendUrl = process.env.AMPLIFY_BACKEND_URL || 'http://localhost:3001'

/** Capacitor serves the bundled app from these origins. */
const NATIVE_ORIGINS = new Set(['https://localhost', 'capacitor://localhost', 'ionic://localhost'])

const SDK_ALLOW_HEADERS = [
  'authorization',
  'x-client-info',
  'apikey',
  'content-type',
  'x-retry-count',
  'x-amplifygen3-session',
  'x-amplifygen3-code-challenge',
].join(', ')

function nativeCorsHeaders(origin: string | undefined) {
  if (!origin || !NATIVE_ORIGINS.has(origin)) return null
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': SDK_ALLOW_HEADERS,
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Expose-Headers': 'x-amplifygen3-set-session, content-range, content-length',
    Vary: 'Origin',
  }
}

const localBackend: ProxyOptions = {
  target: backendUrl,
  changeOrigin: true,
  configure: (proxy) => {
    proxy.on('proxyReq', (proxyReq, req) => {
      // The backend doesn't know the tailnet URL or the Capacitor WebView origin.
      // Present those same-app requests as the backend's own origin, which it always trusts.
      const { origin, host } = req.headers
      const tailnet = Boolean(origin && host?.endsWith('.ts.net') && origin === `https://${host}`)
      const native = Boolean(origin && NATIVE_ORIGINS.has(origin))
      if (tailnet || native) proxyReq.setHeader('origin', new URL(backendUrl).origin)
    })
    proxy.on('proxyRes', (proxyRes, req) => {
      const cors = nativeCorsHeaders(req.headers.origin)
      if (!cors) return
      for (const [key, value] of Object.entries(cors)) proxyRes.headers[key] = value
    })
  },
}

function nativePreflight(): Plugin {
  const handle = (req: { method?: string; headers: { origin?: string } }, res: { statusCode: number; setHeader: (k: string, v: string) => void; end: () => void }, next: () => void) => {
    const cors = nativeCorsHeaders(req.headers.origin)
    if (req.method === 'OPTIONS' && cors) {
      res.statusCode = 204
      for (const [key, value] of Object.entries(cors)) res.setHeader(key, value)
      res.end()
      return
    }
    next()
  }
  return {
    name: 'native-preflight',
    configureServer(server) {
      server.middlewares.use(handle)
    },
    configurePreviewServer(server) {
      server.middlewares.use(handle)
    },
  }
}

const backendProxy = {
  '/api': 'http://127.0.0.1:8787',
  '/auth': localBackend,
  '/rest': localBackend,
}

// Amplify Gen 3 sets these for `local run` and every deployment. Both are safe
// in browser code (the publishable key only grants anon / the signed-in user;
// row level security protects the data).
export default defineConfig({
  plugins: [react(), nativePreflight()],
  server: {
    // Lets a phone open the dev server through `tailscale serve` (https://<machine>.<tailnet>.ts.net).
    allowedHosts: ['.ts.net'],
    proxy: backendProxy,
  },
  preview: {
    allowedHosts: ['.ts.net'],
    proxy: backendProxy,
  },
  define: {
    'import.meta.env.AMPLIFY_BACKEND_URL': JSON.stringify(process.env.AMPLIFY_BACKEND_URL ?? ''),
    // Only the bundled iPhone app needs this, when /api is not on the backend's host.
    'import.meta.env.GYM_API_URL': JSON.stringify(process.env.GYM_API_URL ?? ''),
    'import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY': JSON.stringify(
      process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? '',
    ),
  },
})
