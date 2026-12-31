#!/usr/bin/env node
/** Copy the pose WASM next to the app so an iPhone can count reps without the CDN. */
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const from = join(root, 'node_modules/@mediapipe/tasks-vision/wasm')
const to = join(root, 'public/mediapipe/wasm')
const files = [
  'vision_wasm_internal.js',
  'vision_wasm_internal.wasm',
  'vision_wasm_module_internal.js',
  'vision_wasm_module_internal.wasm',
]

if (!existsSync(from)) {
  console.error('Install dependencies first: pnpm install')
  process.exit(1)
}
mkdirSync(to, { recursive: true })
for (const file of files) copyFileSync(join(from, file), join(to, file))
console.log(`Copied pose WASM to ${to}`)
