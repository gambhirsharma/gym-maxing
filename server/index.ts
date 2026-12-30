import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { UserData, resolveToken, takeEstimate, userFromJwt } from './data'
import { FoodError, estimateMeal, parseMeal } from './food'
import { identifyMachine, parseMachinePhoto } from './machine'
import { createMcpServer } from './tools'

/**
 * GymMaxing API, served under /api next to the static app (adapter-nodejs `--route /api`).
 *
 *   GET  /api/health  liveness check
 *   POST /api/food/estimate  meal photo or description to calories; `Authorization: Bearer <the user's session JWT>`
 *   POST /api/machine/identify  machine photo to catalog matches; same auth. Photos are not stored.
 *   POST /api/mcp     MCP over Streamable HTTP, stateless; `Authorization: Bearer gmx_…` (a token from Account → AI assistants)
 */

const MAX_BODY = 2_500_000

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers })
  res.end(JSON.stringify(body))
}

/** JSON-RPC error shape, so MCP clients show the message. */
const rpcError = (code: number, message: string) => ({ jsonrpc: '2.0', error: { code, message }, id: null })

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY) throw Object.assign(new Error('Request body too large'), { status: 413 })
    chunks.push(chunk as Buffer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw Object.assign(new Error('Body is not valid JSON'), { status: 400 })
  }
}

function bearer(req: IncomingMessage) {
  const h = req.headers.authorization ?? ''
  const m = /^Bearer\s+(\S+)$/i.exec(h)
  return m?.[1] ?? null
}

async function handleMcp(req: IncomingMessage, res: ServerResponse) {
  // Stateless server: no session to resume or stream to open.
  if (req.method !== 'POST') {
    return send(res, 405, rpcError(-32000, 'Method not allowed. POST JSON-RPC to this URL.'), { allow: 'POST' })
  }

  const token = bearer(req)
  const userId = token ? await resolveToken(token) : null
  if (!userId) {
    return send(
      res,
      401,
      rpcError(-32001, token ? 'This MCP token is invalid or was revoked.' : 'Missing token. Send Authorization: Bearer <your GymMaxing MCP token>.'),
      { 'www-authenticate': 'Bearer realm="GymMaxing", error="invalid_token"' },
    )
  }

  const body = await readJson(req)
  const server = createMcpServer(new UserData(userId))
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  res.on('close', () => {
    void transport.close()
    void server.close()
  })
  await server.connect(transport)
  await transport.handleRequest(req, res, body)
}

/** The bundled iPhone app calls this server from its own origin. */
const NATIVE_ORIGINS = new Set(['https://localhost', 'capacitor://localhost'])

const DAILY_ESTIMATES = Number(process.env.FOOD_DAILY_LIMIT) || 40

async function nativeCors(req: IncomingMessage, res: ServerResponse) {
  const { origin } = req.headers
  if (origin && NATIVE_ORIGINS.has(origin)) {
    res.setHeader('access-control-allow-origin', origin)
    res.setHeader('vary', 'Origin')
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'authorization, content-type' })
      res.end()
      return true
    }
  }
  return false
}

async function handleEstimate(req: IncomingMessage, res: ServerResponse) {
  const { origin } = req.headers
  if (origin && NATIVE_ORIGINS.has(origin)) {
    res.setHeader('access-control-allow-origin', origin)
    res.setHeader('vary', 'Origin')
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'authorization, content-type' })
      return res.end()
    }
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' }, { allow: 'POST' })
  try {
    const token = bearer(req)
    const userId = token ? await userFromJwt(token) : null
    if (!userId) throw new FoodError(401, 'You’ve been signed out. Sign in again to use AI estimates.')
    const meal = parseMeal(await readJson(req))
    if (!(await takeEstimate(userId, DAILY_ESTIMATES))) {
      throw new FoodError(429, 'You’ve reached today’s limit for AI estimates. You can still enter meals by hand.')
    }
    return send(res, 200, await estimateMeal(meal))
  } catch (err) {
    const status = (err as { status?: number }).status ?? 500
    if (status === 500) console.error('[food]', err)
    return send(res, status, { error: status === 500 ? 'Something went wrong. Please try again.' : (err as Error).message })
  }
}

async function handleIdentify(req: IncomingMessage, res: ServerResponse) {
  if (await nativeCors(req, res)) return
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' }, { allow: 'POST' })
  try {
    const token = bearer(req)
    const userId = token ? await userFromJwt(token) : null
    if (!userId) throw new FoodError(401, 'You’ve been signed out. Sign in again to identify a machine.')
    const photo = parseMachinePhoto(await readJson(req))
    if (!(await takeEstimate(userId, DAILY_ESTIMATES))) {
      throw new FoodError(429, 'You’ve reached today’s limit for AI photo checks. Pick the machine by hand.')
    }
    return send(res, 200, await identifyMachine(photo))
  } catch (err) {
    const status = (err as { status?: number }).status ?? 500
    if (status === 500) console.error('[machine]', err)
    return send(res, status, { error: status === 500 ? 'Something went wrong. Please try again.' : (err as Error).message })
  }
}

export const app = createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname.replace(/\/+$/, '')
  try {
    if (path === '/api/health') return send(res, 200, { ok: true })
    if (path === '/api/food/estimate') return await handleEstimate(req, res)
    if (path === '/api/machine/identify') return await handleIdentify(req, res)
    if (path === '/api/mcp') return await handleMcp(req, res)
    return send(res, 404, { error: 'Not found' })
  } catch (err) {
    const status = (err as { status?: number }).status ?? 500
    if (status === 500) console.error('[api]', err)
    if (!res.headersSent) send(res, status, rpcError(-32603, status === 500 ? 'Internal server error' : (err as Error).message))
  }
})

/** Listen only when this file is the process entry, so tests can import the server. */
const entry = process.argv[1] ? resolve(process.argv[1]) : ''
if (entry === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8787)
  const host = process.env.HOST ?? '127.0.0.1'
  app.listen(port, host, () => console.log(`[api] listening on http://${host}:${port}/api`))
}
