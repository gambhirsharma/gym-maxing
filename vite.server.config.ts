import { defineConfig } from 'vite'

// Bundles the /api server (server/index.ts) into one file with its dependencies, so the
// Amplify Node.js adapter can run it without a separate install. `pnpm build:api`.
export default defineConfig({
  build: {
    ssr: 'server/index.ts',
    outDir: 'server-dist',
    emptyOutDir: true,
    target: 'node22',
    copyPublicDir: false,
    rolldownOptions: { output: { format: 'esm', entryFileNames: 'index.mjs' } },
  },
  ssr: { target: 'node', noExternal: true },
})
