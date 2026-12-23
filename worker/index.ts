import { Hono } from 'hono'
import { cors } from 'hono/cors'
import admin from './admin'
import { ADMIN_PAGE } from './adminPage'
import { requestId } from './crypto'
import { iconResponse } from './icon'
import { handleMcp } from './mcp'
import { ensureSchema } from './schema'
import type { Env } from './types'
import v1 from './v1'

type Variables = { requestId: string }

const MAX_BODY_BYTES = 256 * 1024

const app = new Hono<{ Bindings: Env; Variables: Variables }>()

app.use(
  '*',
  cors({
    origin: (origin) => origin || '*',
    credentials: true,
    allowHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'Accept', 'MCP-Protocol-Version'],
  }),
)

app.use('*', async (c, next) => {
  c.set('requestId', requestId())
  const length = Number(c.req.header('Content-Length') || 0)
  if (length > MAX_BODY_BYTES) {
    return c.json(
      {
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Request body too large' },
        request_id: c.get('requestId'),
      },
      413,
    )
  }
  if (c.env.DB) await ensureSchema(c.env.DB)
  await next()
})

app.get('/favicon.ico', () => iconResponse())
app.get('/favicon.svg', () => iconResponse())
app.get('/icon.svg', () => iconResponse())

app.get('/health', (c) =>
  c.json({
    success: true,
    data: {
      ok: true,
      db: Boolean(c.env.DB),
      adminConfigured: Boolean(c.env.ADMIN_PASSWORD?.trim() && c.env.ADMIN_SECRET?.trim()),
    },
    request_id: c.get('requestId'),
  }),
)

app.get('/', (c) => c.html(ADMIN_PAGE))
app.get('/admin', (c) => c.html(ADMIN_PAGE))

app.route('/admin', admin)
app.route('/v1', v1)
app.all('/mcp', (c) => handleMcp(c.req.raw, c.env, c.get('requestId')))
app.all('/mcp/:token', (c) => handleMcp(c.req.raw, c.env, c.get('requestId')))

app.notFound((c) =>
  c.json(
    {
      success: false,
      error: { code: 'NOT_FOUND', message: 'Not found' },
      request_id: c.get('requestId'),
    },
    404,
  ),
)

export default app
