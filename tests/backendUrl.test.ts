import { describe, expect, it } from 'vitest'
import { resolveBackendUrl } from '../src/account/backendUrl'

describe('resolveBackendUrl', () => {
  it('sends a local Vite page through its own origin proxy', () => {
    expect(resolveBackendUrl('http://localhost:3001', '127.0.0.1', 'http://127.0.0.1:5174'))
      .toBe('http://127.0.0.1:5174')
    expect(resolveBackendUrl('http://localhost:3001', 'localhost', 'http://localhost:5173'))
      .toBe('http://localhost:5173')
  })

  it('keeps the baked-in URL for the native WebView and a remote backend', () => {
    expect(resolveBackendUrl('http://localhost:3001', 'localhost', 'https://localhost'))
      .toBe('http://localhost:3001')
    expect(resolveBackendUrl('https://example.amplifyapp.com', 'gym.example', 'https://gym.example'))
      .toBe('https://example.amplifyapp.com')
  })

  it('uses the page origin on the tailnet', () => {
    expect(resolveBackendUrl('http://localhost:3001', 'box.tail.ts.net', 'https://box.tail.ts.net'))
      .toBe('https://box.tail.ts.net')
  })
})
