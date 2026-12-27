const LAUNCH_KEY = 'gymx.launchIntro.v1'
const LOGIN_KEY = 'gymx.loginIntro.v1'

export type IntroSessionStatus = 'loading' | 'signed-out' | 'signed-in' | 'disabled'
export type IntroKind = 'launch' | 'login'

function seen(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function mark(key: string) {
  try {
    localStorage.setItem(key, '1')
  } catch {
    /* storage blocked */
  }
}

export function launchIntroSeen(): boolean {
  return seen(LAUNCH_KEY)
}

export function loginIntroSeen(): boolean {
  return seen(LOGIN_KEY)
}

export function markIntroSeen(kind: IntroKind) {
  mark(kind === 'login' ? LOGIN_KEY : LAUNCH_KEY)
  // A first launch that is already signed in counts as the first login intro too.
  if (kind === 'launch') return
  mark(LAUNCH_KEY)
}

/**
 * Play the Hex Rank-Up start animation on the first launch, then again the first
 * time this device signs in. A restored session is a launch, not a login.
 */
export function nextStartIntro(
  sessionStatus: IntroSessionStatus,
  previousStatus: IntroSessionStatus | null,
): IntroKind | null {
  if (sessionStatus === 'loading') return null
  const firstResolved = previousStatus === null || previousStatus === 'loading'
  if (firstResolved && !launchIntroSeen()) return 'launch'
  if (previousStatus === 'signed-out' && sessionStatus === 'signed-in' && !loginIntroSeen()) return 'login'
  return null
}
