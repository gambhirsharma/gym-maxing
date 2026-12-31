#!/usr/bin/env node
/**
 * Build the web app and sync it into the Capacitor Android project.
 *
 *   pnpm android          bundled app; talks to this machine over Tailscale
 *   pnpm android:live     WebView loads the Tailscale HTTPS site (fastest while iterating)
 *   pnpm android:apk      sync, then build a debug APK
 *   pnpm android:run      sync, build, then install and open it on the connected phone
 *
 * Building needs JDK 21+ and the Android SDK (ANDROID_HOME). Works on Linux, macOS and Windows.
 *
 * Against the production backend:
 *   GYM_BACKEND_URL=https://your-app.example GYM_BACKEND_KEY=hpk_… pnpm android:apk
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const APP_ID = 'app.gymmaxing.android'
const windows = process.platform === 'win32'
const live = process.argv.includes('--live')
const install = process.argv.includes('--run')
const apk = install || process.argv.includes('--apk')

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: windows, ...options })
  if (result.error) console.error(`Could not run ${command}: ${result.error.message}`)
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

const chosenUrl = live ? process.env.GYM_ANDROID_LIVE_URL : process.env.GYM_BACKEND_URL
const host = chosenUrl ? null : tailscaleHost()
const targetUrl = chosenUrl || (host ? `https://${host}` : '')
if (!targetUrl) {
  console.error(`Set ${live ? 'GYM_ANDROID_LIVE_URL' : 'GYM_BACKEND_URL'}, or run Tailscale so the phone can reach this machine.`)
  process.exit(1)
}

const env = {
  ...process.env,
  AMPLIFY_BACKEND_URL: live ? (process.env.AMPLIFY_BACKEND_URL || 'http://localhost:3001') : targetUrl,
  AMPLIFY_BACKEND_PUBLISHABLE_KEY:
    process.env.GYM_BACKEND_KEY || process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY || 'hpk_v1.local',
}
// capacitor.config.ts reads these, so a leftover value must not turn a bundled build into a live one.
delete env.GYM_IOS_LIVE_URL
delete env.GYM_ANDROID_LIVE_URL
if (live) env.GYM_ANDROID_LIVE_URL = targetUrl

run('node', ['scripts/copy-pose-assets.mjs'], { env })
if (!live || !existsSync('dist/index.html')) run('pnpm', ['exec', 'vite', 'build'], { env })
run('pnpm', ['exec', 'cap', 'sync', 'android'], { env })

if (apk) {
  run(windows ? 'gradlew.bat' : './gradlew', [install ? 'installDebug' : 'assembleDebug'], { cwd: 'android', env })
}
if (install) {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
  const adb = sdk ? join(sdk, 'platform-tools', windows ? 'adb.exe' : 'adb') : 'adb'
  run(adb, ['shell', 'am', 'start', '-n', `${APP_ID}/.MainActivity`])
}

console.log(`\nGymMaxing Android ${apk ? 'app' : 'project'} is ready.`)
console.log(live ? `The app will load ${targetUrl}` : `The bundled app will call ${targetUrl}`)
if (apk) console.log('APK: android/app/build/outputs/apk/debug/app-debug.apk')
else console.log('Next: pnpm android:apk, or open the android/ folder in Android Studio.')
