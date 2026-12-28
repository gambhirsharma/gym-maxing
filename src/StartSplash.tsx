import { useEffect, useState } from 'react'

const HOLD_MS = 2200
const FADE_MS = 420

/** Full-screen Hex Rank-Up intro shown the first time the app starts. */
export function StartSplash({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const hold = window.setTimeout(() => setLeaving(true), reduce ? 700 : HOLD_MS)
    return () => window.clearTimeout(hold)
  }, [])

  useEffect(() => {
    if (!leaving) return
    const done = window.setTimeout(onDone, FADE_MS)
    return () => window.clearTimeout(done)
  }, [leaving, onDone])

  const skip = () => setLeaving(true)

  return (
    <div
      className={leaving ? 'start-splash leaving' : 'start-splash'}
      role="dialog"
      aria-label="GymMaxing is starting"
      onClick={skip}
    >
      <div className="start-splash-inner">
        <svg className="start-mark" viewBox="8 4 84 92" width="112" height="123" aria-hidden>
          <polygon
            className="start-hex"
            points="50,12 83,31 83,69 50,88 17,69 17,31"
            fill="none"
            stroke="#47463f"
            strokeWidth={6}
            strokeLinejoin="round"
          />
          <g fill="none" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round">
            <polyline className="start-chevron base" points="33,72 50,56 67,72" stroke="#47463f" />
            <polyline className="start-chevron mid" points="33,58 50,42 67,58" stroke="#a47b58" />
            <polyline className="start-chevron top" points="33,44 50,28 67,44" stroke="#de6b35" />
          </g>
        </svg>
        <p className="start-word">
          Gym<span>Maxing</span>
        </p>
      </div>
    </div>
  )
}
