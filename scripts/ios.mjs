#!/usr/bin/env node
/**
 * Build the web app and sync it into the Capacitor iOS project.
 *
 *   pnpm ios              bundled app; talks to this machine over Tailscale
 *   pnpm ios:live         WebView loads the Tailscale HTTPS site (fastest while iterating)
 *   pnpm ios:open         sync, then open Xcode (macOS only)
 *
 * Later, against the production backend:
 *   GYM_BACKEND_URL=https://your-app.example GYM_BACKEND_KEY=hpk_… pnpm ios
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const live = process.argv.includes('--live')
const open = process.argv.includes('--open')

function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { stdio: 'inherit', env, shell: false })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

function tailscaleHost() {
  const result = spawnSync('tailscale', ['status', '--json'], { encoding: 'utf8' })
  if (result.status !== 0 || !result.stdout) return null
  try {
    const dns = JSON.parse(result.stdout)?.Self?.DNSName
    return typeof dns === 'string' ? dns.replace(/\.$/, '') : null
  } catch {
    return null
  }
}

const host = tailscaleHost()
const liveUrl = process.env.GYM_IOS_LIVE_URL || (host ? `https://${host}` : '')
const backendUrl = process.env.GYM_BACKEND_URL || liveUrl
const backendKey = process.env.GYM_BACKEND_KEY || process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY || 'hpk_v1.local'

if (live && !liveUrl) {
  console.error('Live mode needs Tailscale, or set GYM_IOS_LIVE_URL to the HTTPS URL of this machine.')
  process.exit(1)
}
if (!live && !backendUrl) {
  console.error('Set GYM_BACKEND_URL, or run Tailscale so the iPhone can reach this machine.')
  process.exit(1)
}

const env = {
  ...process.env,
  AMPLIFY_BACKEND_URL: live ? (process.env.AMPLIFY_BACKEND_URL || 'http://localhost:3001') : backendUrl,
  AMPLIFY_BACKEND_PUBLISHABLE_KEY: backendKey,
}
if (live) env.GYM_IOS_LIVE_URL = liveUrl
else delete env.GYM_IOS_LIVE_URL

run('node', ['scripts/copy-pose-assets.mjs'], env)
if (!live || !existsSync('dist/index.html')) {
  run('pnpm', ['exec', 'vite', 'build'], env)
}
run('pnpm', ['exec', 'cap', 'sync', 'ios'], env)

const target = live ? liveUrl : backendUrl
console.log(`\nGymMaxing iOS project is ready.`)
console.log(live ? `The app will load ${liveUrl}` : `The bundled app will call ${target}`)
console.log('Keep the local backend and the Tailscale HTTPS site running while you test.')

if (open) {
  if (process.platform !== 'darwin') {
    console.log('Xcode only runs on a Mac. Copy this repo there, then: pnpm ios:open')
    process.exit(0)
  }
  run('pnpm', ['exec', 'cap', 'open', 'ios'], env)
} else if (process.platform !== 'darwin') {
  console.log('On a Mac with Xcode: pnpm ios:open, pick your iPhone, then Run.')
}
