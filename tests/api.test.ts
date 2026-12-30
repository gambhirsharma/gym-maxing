import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AddressInfo } from 'node:net'
import { app } from '../server/index'
import { TOKEN_PATTERN, hashToken, resolveToken } from '../server/data'

let base = ''
const server = app

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const { port } = server.address() as AddressInfo
  base = `http://127.0.0.1:${port}`
})

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
})

describe('api server', () => {
  it('answers the health check used to see if the platform is up', async () => {
    const res = await fetch(`${base}/api/health`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  it('rejects meal and machine photo calls that are unauthenticated or use the wrong method', async () => {
    const foodGet = await fetch(`${base}/api/food/estimate`)
    expect(foodGet.status).toBe(405)
    const foodAnon = await fetch(`${base}/api/food/estimate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    expect(foodAnon.status).toBe(401)

    const machineGet = await fetch(`${base}/api/machine/identify`)
    expect(machineGet.status).toBe(405)
    const machineAnon = await fetch(`${base}/api/machine/identify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    expect(machineAnon.status).toBe(401)
  })

  it('rejects MCP calls that have no token, a bad token, or the wrong method', async () => {
    const missing = await fetch(`${base}/api/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    expect(missing.status).toBe(401)
    expect(await missing.json()).toMatchObject({ error: { code: -32001 } })

    const bad = await fetch(`${base}/api/mcp`, {
      method: 'POST',
      headers: { authorization: 'Bearer not-a-token', 'content-type': 'application/json' },
      body: '{}',
    })
    expect(bad.status).toBe(401)

    const get = await fetch(`${base}/api/mcp`)
    expect(get.status).toBe(405)
  })

  it('accepts only the token shape the app creates, and hashes it stably', async () => {
    const token = `gmx_${'a'.repeat(43)}`
    expect(TOKEN_PATTERN.test(token)).toBe(true)
    expect(TOKEN_PATTERN.test('gmx_short')).toBe(false)
    expect(hashToken(token)).toHaveLength(64)
    expect(hashToken(token)).toBe(hashToken(token))
    expect(await resolveToken('nope')).toBeNull()
  })
})
