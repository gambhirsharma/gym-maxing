import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Amplify Gen 3 sets these for `local run` and every deployment. Both are safe
// in browser code (the publishable key only grants anon / the signed-in user;
// row level security protects the data).
export default defineConfig({
  plugins: [react()],
  // `pnpm dev:api` runs the /api server (MCP endpoint) on 8787; deployed, Amplify routes /api to it.
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
  define: {
    'import.meta.env.AMPLIFY_BACKEND_URL': JSON.stringify(process.env.AMPLIFY_BACKEND_URL ?? ''),
    'import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY': JSON.stringify(
      process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? '',
    ),
  },
})
