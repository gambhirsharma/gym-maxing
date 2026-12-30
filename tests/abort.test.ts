import { describe, expect, it } from 'vitest'
import { abortAfter } from '../src/abort'

describe('abortAfter', () => {
  it('aborts when the caller aborts', () => {
    const caller = new AbortController()
    const signal = abortAfter(caller.signal, 30_000)
    expect(signal.aborted).toBe(false)
    caller.abort()
    expect(signal.aborted).toBe(true)
  })
})
