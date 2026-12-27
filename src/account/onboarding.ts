import type { Profile } from './profile'

const TOUR_PREFIX = 'gymx.tour.v1.'

/** An account is established once it has a name and a training goal. */
export function accountEstablished(profile: Pick<Profile, 'display_name' | 'goal'> | null): boolean {
  return Boolean(profile?.display_name?.trim() && profile.goal)
}

export function tourSeen(userId: string): boolean {
  try {
    return localStorage.getItem(TOUR_PREFIX + userId) === '1'
  } catch {
    return false
  }
}

export function markTourSeen(userId: string) {
  try {
    localStorage.setItem(TOUR_PREFIX + userId, '1')
  } catch {
    /* storage blocked */
  }
}
