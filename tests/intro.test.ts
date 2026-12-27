import { beforeEach, describe, expect, it } from 'vitest'
import { launchIntroSeen, loginIntroSeen, markIntroSeen, nextStartIntro } from '../src/intro'

describe('start intro', () => {
  beforeEach(() => localStorage.clear())

  it('waits until the session is known', () => {
    expect(nextStartIntro('loading', null)).toBeNull()
  })

  it('plays a launch intro the first time the session resolves', () => {
    expect(nextStartIntro('signed-out', 'loading')).toBe('launch')
    expect(nextStartIntro('signed-in', null)).toBe('launch')
    expect(nextStartIntro('disabled', 'loading')).toBe('launch')
  })

  it('plays a login intro the first time the user signs in', () => {
    markIntroSeen('launch')
    expect(nextStartIntro('signed-in', 'signed-out')).toBe('login')
  })

  it('does not treat a restored session as a login', () => {
    markIntroSeen('launch')
    expect(nextStartIntro('signed-in', 'loading')).toBeNull()
  })

  it('does not replay either intro after it has been seen', () => {
    markIntroSeen('launch')
    markIntroSeen('login')
    expect(launchIntroSeen()).toBe(true)
    expect(loginIntroSeen()).toBe(true)
    expect(nextStartIntro('signed-out', 'loading')).toBeNull()
    expect(nextStartIntro('signed-in', 'signed-out')).toBeNull()
  })
})
