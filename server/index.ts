import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { UserData, resolveToken } from './data'
import { createMcpServer } from './tools'

/**
 * GymMaxing API, served under /api next to the static app (adapter-nodejs `--route /api`).
 *
 *   GET  /api/health  liveness check
 *   POST /api/mcp     MCP over Streamable HTTP, stateless; `Authorization: Bearer gmx_…` (a token from Account → AI assistants)
 */

const MAX_BODY = 1_000_000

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

const app = createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname.replace(/\/+$/, '')
  try {
    if (path === '/api/health') return send(res, 200, { ok: true })
    if (path === '/api/mcp') return await handleMcp(req, res)
    return send(res, 404, { error: 'Not found' })
  } catch (err) {
    const status = (err as { status?: number }).status ?? 500
    if (status === 500) console.error('[api]', err)
    if (!res.headersSent) send(res, status, rpcError(-32603, status === 500 ? 'Internal server error' : (err as Error).message))
  }
})

const port = Number(process.env.PORT ?? 8787)
const host = process.env.HOST ?? '127.0.0.1'
app.listen(port, host, () => console.log(`[api] listening on http://${host}:${port}/api`))
