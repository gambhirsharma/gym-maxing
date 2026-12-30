/** True for the WebView hosts Capacitor uses for a bundled app. */
export function isNativeAppHost(hostname: string) {
  return hostname === 'localhost' || hostname === '127.0.0.1'
}

/**
 * The local backend listens on this machine's localhost. A phone on the tailnet
 * cannot reach that, so a `.ts.net` page talks to the Vite proxy on its own origin.
 * The native app is served from localhost inside the WebView, so it uses the
 * Tailscale (or later production) URL baked in at build time.
 */
export function resolveBackendUrl(configuredUrl: string, hostname: string, origin: string) {
  if (!configuredUrl) return ''
  // A local Vite page talks to the backend through the same-origin proxy, so the
  // browser never has to CORS-fetch localhost:3001. The native WebView is
  // https://localhost or capacitor://localhost and keeps the baked-in URL.
  const localHttpPage = origin.startsWith('http://') && (hostname === 'localhost' || hostname === '127.0.0.1')
  const viaProxy = configuredUrl.startsWith('http://localhost:') && (hostname.endsWith('.ts.net') || localHttpPage)
  return viaProxy ? origin : configuredUrl
}

/** Cookie sessions stay first-party on the web. A native app on another host keeps the session in token mode. */
export function nativeAuthMode(native: boolean, backendUrl: string, pageHostname: string): 'token' | undefined {
  if (!native || !backendUrl) return undefined
  try {
    return new URL(backendUrl).hostname === pageHostname ? undefined : 'token'
  } catch {
    return 'token'
  }
}
