#!/usr/bin/env node
/**
 * Archive GymMaxing for TestFlight. macOS and Xcode only.
 *
 *   pnpm ios
 *   APPLE_TEAM_ID=ABCDE12345 pnpm ios:testflight
 *
 * Then upload the ipa with Transporter or Xcode Organizer.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'

if (process.platform !== 'darwin') {
  console.error('TestFlight archives need a Mac with Xcode.')
  process.exit(1)
}

const team = process.env.APPLE_TEAM_ID
if (!team) {
  console.error('Set APPLE_TEAM_ID to your Apple Developer team id.')
  process.exit(1)
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

mkdirSync('ios/App/output', { recursive: true })
run('xcodebuild', [
  '-project', 'ios/App/App.xcodeproj',
  '-scheme', 'App',
  '-configuration', 'Release',
  '-destination', 'generic/platform=iOS',
  '-archivePath', 'ios/App/output/GymMaxing.xcarchive',
  `DEVELOPMENT_TEAM=${team}`,
  'archive',
])
run('xcodebuild', [
  '-exportArchive',
  '-archivePath', 'ios/App/output/GymMaxing.xcarchive',
  '-exportPath', 'ios/App/output/export',
  '-exportOptionsPlist', 'ios/ExportOptions.plist',
])
console.log('Archive ready. Upload ios/App/output/export to App Store Connect for TestFlight.')
