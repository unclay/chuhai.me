import { Hono } from 'hono'
import { cors } from 'hono/cors'
import {
  clearSessionCookie,
  COOKIE_NAME,
  createSessionToken,
  parseCookie,
  sessionCookie,
  verifySessionToken,
} from './auth'
import {
  deleteCollection,
  deleteRecord,
  getCollection,
  listCollections,
  listRecords,
} from './collections'
import { handleMcp } from './mcp'
import { ensureSchema } from './schema'
import {
  createCategory,
  createLink,
  createNote,
  createProject,
  deleteCategory,
  deleteLink,
  deleteNote,
  deleteProject,
  getDefaultProject,
  listCategories,
  listLinks,
  listNav,
  listNotes,
  listProjects,
  listTags,
  rotateProjectToken,
  updateCategory,
  updateLink,
  updateNote,
  updateProject,
} from './store'
import type { Env } from './types'
import { StoreError } from './types'
import v1 from './v1'

type Variables = {
  authed: boolean
}

const corsOptions = {
  origin: (origin: string) => origin || '*',
  credentials: true,
  allowHeaders: [
    'Content-Type',
    'Authorization',
    'Accept',
    'X-API-Token',
    'X-API-Key',
    'MCP-Protocol-Version',
    'Mcp-Session-Id',
    'Mcp-Method',
    'Mcp-Name',
  ],
}

const api = new Hono<{ Bindings: Env; Variables: Variables }>()

function isAdminConfigured(env: Env) {
  return Boolean(env.ADMIN_PASSWORD?.trim() && env.ADMIN_SECRET?.trim())
}

function fail(err: unknown) {
  if (err instanceof StoreError) return { error: err.message, status: err.status }
  return { error: err instanceof Error ? err.message : '请求失败', status: 500 }
}

api.use('*', cors(corsOptions))

api.use('*', async (c, next) => {
  if (!c.env.DB) {
    return c.json({ error: '未绑定 D1 数据库，请确认部署已自动创建 DB 绑定' }, 503)
  }
  await ensureSchema(c.env.DB, c.env)
  await next()
})

async function requireAuth(c: {
  req: { header: (name: string) => string | undefined }
  env: Env
  json: (body: unknown, status?: number) => Response
  set: (key: 'authed', value: boolean) => void
}): Promise<Response | null> {
  if (!isAdminConfigured(c.env)) {
    return c.json({ error: '请先在 Cloudflare 配置 ADMIN_PASSWORD、ADMIN_SECRET' }, 503)
  }
  const token = parseCookie(c.req.header('Cookie') ?? null, COOKIE_NAME)
  const ok = await verifySessionToken(c.env.ADMIN_SECRET!, token)
  if (!ok) return c.json({ error: '未登录' }, 401)
  c.set('authed', true)
  return null
}

async function defaultProjectId(db: D1Database) {
  const project = await getDefaultProject(db)
  return project.id
}

api.get('/nav', async (c) => {
  const categories = await listNav(c.env.DB!, await defaultProjectId(c.env.DB!))
  return c.json({ categories })
})

api.get('/admin/me', async (c) => {
  if (!isAdminConfigured(c.env)) {
    return c.json({ authenticated: false, adminConfigured: false })
  }
  const token = parseCookie(c.req.header('Cookie') ?? null, COOKIE_NAME)
  const ok = await verifySessionToken(c.env.ADMIN_SECRET!, token)
  return c.json({ authenticated: ok, adminConfigured: true })
})

api.post('/admin/login', async (c) => {
  if (!isAdminConfigured(c.env)) {
    return c.json(
      { error: '尚未配置后台密钥。请到 Cloudflare 项目 Settings → Variables，添加 ADMIN_PASSWORD 和 ADMIN_SECRET 后重新部署。' },
      503,
    )
  }
  const body = await c.req.json<{ password?: string }>().catch(() => ({} as { password?: string }))
  if (!body.password || body.password !== c.env.ADMIN_PASSWORD) {
    return c.json({ error: '密码错误' }, 401)
  }
  const token = await createSessionToken(c.env.ADMIN_SECRET!)
  c.header('Set-Cookie', sessionCookie(token))
  return c.json({ ok: true })
})

api.post('/admin/logout', async (c) => {
  c.header('Set-Cookie', clearSessionCookie())
  return c.json({ ok: true })
})

api.get('/admin/projects', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const projects = await listProjects(c.env.DB!, c.env.ADMIN_SECRET)
  return c.json({
    projects,
    mcp_path: '/mcp',
    api_path: '/api/v1',
  })
})

api.post('/admin/projects', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    const body = await c.req.json<{ name?: string; slug?: string }>()
    const project = await createProject(c.env.DB!, body, c.env.ADMIN_SECRET)
    return c.json({ project }, 201)
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

api.put('/admin/projects/:id', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    const body = await c.req.json<{ name?: string; slug?: string }>()
    const project = await updateProject(c.env.DB!, Number(c.req.param('id')), body, c.env.ADMIN_SECRET)
    return c.json({ project })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

api.post('/admin/projects/:id/rotate-token', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    const project = await rotateProjectToken(c.env.DB!, Number(c.req.param('id')), c.env.ADMIN_SECRET)
    return c.json({ project })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

api.delete('/admin/projects/:id', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    await deleteProject(c.env.DB!, Number(c.req.param('id')))
    return c.json({ ok: true })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

api.get('/admin/categories', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const categories = await listCategories(c.env.DB!, await defaultProjectId(c.env.DB!))
  return c.json({ categories })
})

api.post('/admin/categories', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    const body = await c.req.json<{ name?: string; description?: string; sort_order?: number }>()
    const category = await createCategory(c.env.DB!, await defaultProjectId(c.env.DB!), body)
    return c.json({ category }, 201)
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

api.put('/admin/categories/:id', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    const body = await c.req.json<{ name?: string; description?: string; sort_order?: number }>()
    const category = await updateCategory(
      c.env.DB!,
      await defaultProjectId(c.env.DB!),
      Number(c.req.param('id')),
      body,
    )
    return c.json({ category })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

api.delete('/admin/categories/:id', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    await deleteCategory(c.env.DB!, await defaultProjectId(c.env.DB!), Number(c.req.param('id')))
    return c.json({ ok: true })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

api.get('/admin/links', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const links = await listLinks(c.env.DB!, await defaultProjectId(c.env.DB!))
  return c.json({ links })
})

api.post('/admin/links', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    const body = await c.req.json<{
      category_id?: number
      name?: string
      description?: string
      url?: string
      icon?: string
      sort_order?: number
    }>()
    const link = await createLink(c.env.DB!, await defaultProjectId(c.env.DB!), body)
    return c.json({ link }, 201)
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

api.put('/admin/links/:id', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    const body = await c.req.json<{
      category_id?: number
      name?: string
      description?: string
      url?: string
      icon?: string
      sort_order?: number
    }>()
    const link = await updateLink(
      c.env.DB!,
      await defaultProjectId(c.env.DB!),
      Number(c.req.param('id')),
      body,
    )
    return c.json({ link })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

api.delete('/admin/links/:id', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    await deleteLink(c.env.DB!, await defaultProjectId(c.env.DB!), Number(c.req.param('id')))
    return c.json({ ok: true })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

api.get('/notes', async (c) => {
  const tag = c.req.query('tag')?.trim() || undefined
  const projectId = await defaultProjectId(c.env.DB!)
  const [notes, tags] = await Promise.all([listNotes(c.env.DB!, projectId, tag), listTags(c.env.DB!, projectId)])
  return c.json({ notes, tags })
})

api.get('/admin/notes', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const tag = c.req.query('tag')?.trim() || undefined
  const projectId = await defaultProjectId(c.env.DB!)
  const [notes, tags] = await Promise.all([listNotes(c.env.DB!, projectId, tag), listTags(c.env.DB!, projectId)])
  return c.json({ notes, tags })
})

api.post('/admin/notes', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    const body = await c.req.json<{ content?: string; tags?: unknown }>()
    const note = await createNote(c.env.DB!, await defaultProjectId(c.env.DB!), body)
    return c.json({ note }, 201)
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

api.put('/admin/notes/:id', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    const body = await c.req.json<{ content?: string; tags?: unknown }>()
    const note = await updateNote(
      c.env.DB!,
      await defaultProjectId(c.env.DB!),
      Number(c.req.param('id')),
      body,
    )
    return c.json({ note })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

api.delete('/admin/notes/:id', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    await deleteNote(c.env.DB!, await defaultProjectId(c.env.DB!), Number(c.req.param('id')))
    return c.json({ ok: true })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

api.get('/admin/collections', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const collections = await listCollections(c.env.DB!, await defaultProjectId(c.env.DB!))
  return c.json({ collections })
})

api.get('/admin/collections/:name', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    const projectId = await defaultProjectId(c.env.DB!)
    const name = c.req.param('name')
    const [collection, records] = await Promise.all([
      getCollection(c.env.DB!, projectId, name),
      listRecords(c.env.DB!, projectId, name),
    ])
    return c.json({ collection, records })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

api.delete('/admin/collections/:name', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    await deleteCollection(c.env.DB!, await defaultProjectId(c.env.DB!), c.req.param('name'))
    return c.json({ ok: true })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

api.delete('/admin/collections/:name/records/:id', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  try {
    await deleteRecord(
      c.env.DB!,
      await defaultProjectId(c.env.DB!),
      c.req.param('name'),
      Number(c.req.param('id')),
    )
    return c.json({ ok: true })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

const app = new Hono<{ Bindings: Env }>()

app.use('/api/*', cors(corsOptions))
app.use('/mcp', cors(corsOptions))

app.use('/api/*', async (c, next) => {
  if (c.req.path === '/api/status') {
    await next()
    return
  }
  if (!c.env.DB) {
    return c.json({ error: '未绑定 D1 数据库，请确认部署已自动创建 DB 绑定' }, 503)
  }
  await ensureSchema(c.env.DB, c.env)
  await next()
})

app.use('/mcp', async (c, next) => {
  if (!c.env.DB) {
    return c.json({ error: '未绑定 D1 数据库，请确认部署已自动创建 DB 绑定' }, 503)
  }
  await ensureSchema(c.env.DB, c.env)
  await next()
})

app.use('/mcp/*', async (c, next) => {
  if (!c.env.DB) {
    return c.json({ error: '未绑定 D1 数据库，请确认部署已自动创建 DB 绑定' }, 503)
  }
  await ensureSchema(c.env.DB, c.env)
  await next()
})

// 配置检查：公开接口，免登录，不依赖 D1 / 不校验 Cookie
app.get('/api/status', (c) =>
  c.json({
    adminConfigured: isAdminConfigured(c.env),
    dbConfigured: Boolean(c.env.DB),
    mcp: true,
  }),
)

app.route('/api/v1', v1)
app.route('/api', api)
app.all('/mcp', (c) => handleMcp(c.req.raw, c.env))
app.all('/mcp/:token', (c) => handleMcp(c.req.raw, c.env))
app.all('*', (c) => {
  if (!c.env.ASSETS) {
    return c.json({ error: '静态资源未绑定' }, 500)
  }
  return c.env.ASSETS.fetch(c.req.raw)
})

export default app
