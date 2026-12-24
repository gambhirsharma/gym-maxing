import { CloudSlash, WarningCircle } from '@phosphor-icons/react'
import { useSync } from './offline'
import type { WorkoutStore } from './store'

/** Says what is still only on this device, and why. Shows nothing while uploads go through. */
export function SyncBanner({ store, onSignIn }: { store: WorkoutStore | null; onSignIn: () => void }) {
  const { connection, pending, refused, durable } = useSync(store)
  if (connection === 'ok' && !refused) return null
  const changes = `${pending} ${pending === 1 ? 'change' : 'changes'}`
  const Icon = refused && connection === 'ok' ? WarningCircle : CloudSlash
  let text: string
  if (connection === 'signed-out') {
    text = pending ? `You’ve been signed out. ${changes} saved on this device. Sign in to upload.` : 'You’ve been signed out. Sign in to see your latest data.'
  } else if (connection === 'offline') {
    text = !pending
      ? 'Offline. Keep going: your workout saves on this device.'
      : durable
        ? `Offline. ${changes} saved on this device, uploading when you’re back.`
        : `Offline, and this browser can’t store your ${changes}. Keep this page open.`
  } else text = `A change couldn’t be uploaded: ${refused} It’s still on this device.`
  return (
    <p className="sync-banner" role="status">
      <Icon className="icon" size={18} aria-hidden />
      <span>{text}</span>
      {connection === 'signed-out'
        ? <button className="pill" onClick={onSignIn}>Sign in</button>
        : <button className="pill" onClick={() => store?.sync?.retry()}>Try now</button>}
    </p>
  )
}
