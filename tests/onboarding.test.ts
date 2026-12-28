import { beforeEach, describe, expect, it } from 'vitest'
import { accountEstablished, markTourSeen, tourSeen } from '../src/account/onboarding'
import { TOUR_STEPS } from '../src/tour'

describe('account setup', () => {
  it('is unfinished until the profile has a name and a goal', () => {
    expect(accountEstablished(null)).toBe(false)
    expect(accountEstablished({ display_name: null, goal: 'strength' })).toBe(false)
    expect(accountEstablished({ display_name: '  ', goal: 'strength' })).toBe(false)
    expect(accountEstablished({ display_name: 'Gambhir', goal: null })).toBe(false)
    expect(accountEstablished({ display_name: 'Gambhir', goal: 'strength' })).toBe(true)
  })
})

describe('app tour', () => {
  beforeEach(() => localStorage.clear())

  it('covers home, plan, fuel, workout, and profile', () => {
    expect(TOUR_STEPS.map((s) => s.tab)).toEqual(['home', 'plan', 'fuel', 'workout', 'profile'])
  })

  it('is remembered per account', () => {
    expect(tourSeen('user-a')).toBe(false)
    markTourSeen('user-a')
    expect(tourSeen('user-a')).toBe(true)
    expect(tourSeen('user-b')).toBe(false)
  })
})
