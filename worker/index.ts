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
import { getNote, listNotes, listTags, setNoteTags } from './notes'
import { ensureSchema } from './schema'
import type { CategoryRow, Env, LinkRow } from './types'

type Variables = {
  authed: boolean
}

const api = new Hono<{ Bindings: Env; Variables: Variables }>()

function isAdminConfigured(env: Env) {
  return Boolean(env.ADMIN_PASSWORD?.trim() && env.ADMIN_SECRET?.trim())
}

api.use('*', cors({ origin: (origin) => origin || '*', credentials: true }))

api.use('*', async (c, next) => {
  if (!c.env.DB) {
    return c.json({ error: '未绑定 D1 数据库，请确认部署已自动创建 DB 绑定' }, 503)
  }
  await ensureSchema(c.env.DB)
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
  const ok = await verifySessionToken(c.env.ADMIN_SECRET, token)
  if (!ok) return c.json({ error: '未登录' }, 401)
  c.set('authed', true)
  return null
}

api.get('/nav', async (c) => {
  const categories = await c.env.DB.prepare(
    'SELECT id, name, description, sort_order FROM categories ORDER BY sort_order ASC, id ASC',
  ).all<CategoryRow>()

  const links = await c.env.DB.prepare(
    'SELECT id, category_id, name, description, url, icon, sort_order FROM links ORDER BY sort_order ASC, id ASC',
  ).all<LinkRow>()

  const grouped = (categories.results ?? []).map((cat) => ({
    ...cat,
    links: (links.results ?? []).filter((link) => link.category_id === cat.id),
  }))

  return c.json({ categories: grouped })
})

api.get('/admin/me', async (c) => {
  if (!isAdminConfigured(c.env)) {
    return c.json({ authenticated: false, adminConfigured: false })
  }
  const token = parseCookie(c.req.header('Cookie') ?? null, COOKIE_NAME)
  const ok = await verifySessionToken(c.env.ADMIN_SECRET, token)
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
  const token = await createSessionToken(c.env.ADMIN_SECRET)
  c.header('Set-Cookie', sessionCookie(token))
  return c.json({ ok: true })
})

api.post('/admin/logout', async (c) => {
  c.header('Set-Cookie', clearSessionCookie())
  return c.json({ ok: true })
})

api.get('/admin/categories', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const rows = await c.env.DB.prepare(
    'SELECT id, name, description, sort_order FROM categories ORDER BY sort_order ASC, id ASC',
  ).all<CategoryRow>()
  return c.json({ categories: rows.results ?? [] })
})

api.post('/admin/categories', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const body = await c.req.json<{ name?: string; description?: string; sort_order?: number }>()
  if (!body.name?.trim()) return c.json({ error: '名称必填' }, 400)
  const result = await c.env.DB.prepare(
    'INSERT INTO categories (name, description, sort_order) VALUES (?, ?, ?) RETURNING id, name, description, sort_order',
  )
    .bind(body.name.trim(), body.description?.trim() ?? '', body.sort_order ?? 0)
    .first<CategoryRow>()
  return c.json({ category: result }, 201)
})

api.put('/admin/categories/:id', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const id = Number(c.req.param('id'))
  const body = await c.req.json<{ name?: string; description?: string; sort_order?: number }>()
  if (!body.name?.trim()) return c.json({ error: '名称必填' }, 400)
  await c.env.DB.prepare(
    'UPDATE categories SET name = ?, description = ?, sort_order = ? WHERE id = ?',
  )
    .bind(body.name.trim(), body.description?.trim() ?? '', body.sort_order ?? 0, id)
    .run()
  const row = await c.env.DB.prepare(
    'SELECT id, name, description, sort_order FROM categories WHERE id = ?',
  )
    .bind(id)
    .first<CategoryRow>()
  if (!row) return c.json({ error: '分类不存在' }, 404)
  return c.json({ category: row })
})

api.delete('/admin/categories/:id', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const id = Number(c.req.param('id'))
  await c.env.DB.prepare('DELETE FROM links WHERE category_id = ?').bind(id).run()
  await c.env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(id).run()
  return c.json({ ok: true })
})

api.get('/admin/links', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const rows = await c.env.DB.prepare(
    'SELECT id, category_id, name, description, url, icon, sort_order FROM links ORDER BY sort_order ASC, id ASC',
  ).all<LinkRow>()
  return c.json({ links: rows.results ?? [] })
})

api.post('/admin/links', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const body = await c.req.json<{
    category_id?: number
    name?: string
    description?: string
    url?: string
    icon?: string
    sort_order?: number
  }>()
  if (!body.category_id || !body.name?.trim() || !body.url?.trim()) {
    return c.json({ error: '分类、名称、链接必填' }, 400)
  }
  const result = await c.env.DB.prepare(
    `INSERT INTO links (category_id, name, description, url, icon, sort_order)
     VALUES (?, ?, ?, ?, ?, ?)
     RETURNING id, category_id, name, description, url, icon, sort_order`,
  )
    .bind(
      body.category_id,
      body.name.trim(),
      body.description?.trim() ?? '',
      body.url.trim(),
      body.icon?.trim() || 'link',
      body.sort_order ?? 0,
    )
    .first<LinkRow>()
  return c.json({ link: result }, 201)
})

api.put('/admin/links/:id', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const id = Number(c.req.param('id'))
  const body = await c.req.json<{
    category_id?: number
    name?: string
    description?: string
    url?: string
    icon?: string
    sort_order?: number
  }>()
  if (!body.category_id || !body.name?.trim() || !body.url?.trim()) {
    return c.json({ error: '分类、名称、链接必填' }, 400)
  }
  await c.env.DB.prepare(
    `UPDATE links
     SET category_id = ?, name = ?, description = ?, url = ?, icon = ?, sort_order = ?
     WHERE id = ?`,
  )
    .bind(
      body.category_id,
      body.name.trim(),
      body.description?.trim() ?? '',
      body.url.trim(),
      body.icon?.trim() || 'link',
      body.sort_order ?? 0,
      id,
    )
    .run()
  const row = await c.env.DB.prepare(
    'SELECT id, category_id, name, description, url, icon, sort_order FROM links WHERE id = ?',
  )
    .bind(id)
    .first<LinkRow>()
  if (!row) return c.json({ error: '链接不存在' }, 404)
  return c.json({ link: row })
})

api.delete('/admin/links/:id', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const id = Number(c.req.param('id'))
  await c.env.DB.prepare('DELETE FROM links WHERE id = ?').bind(id).run()
  return c.json({ ok: true })
})

api.get('/notes', async (c) => {
  const tag = c.req.query('tag')?.trim() || undefined
  const [notes, tags] = await Promise.all([listNotes(c.env.DB, tag), listTags(c.env.DB)])
  return c.json({ notes, tags })
})

api.get('/admin/notes', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const tag = c.req.query('tag')?.trim() || undefined
  const [notes, tags] = await Promise.all([listNotes(c.env.DB, tag), listTags(c.env.DB)])
  return c.json({ notes, tags })
})

api.post('/admin/notes', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const body = await c.req.json<{ content?: string; tags?: unknown }>()
  if (!body.content?.trim()) return c.json({ error: '内容必填' }, 400)
  const result = await c.env.DB.prepare(
    `INSERT INTO notes (content, created_at, updated_at)
     VALUES (?, datetime('now'), datetime('now'))
     RETURNING id`,
  )
    .bind(body.content.trim())
    .first<{ id: number }>()
  if (!result) return c.json({ error: '创建失败' }, 500)
  await setNoteTags(c.env.DB, result.id, body.tags)
  const note = await getNote(c.env.DB, result.id)
  return c.json({ note }, 201)
})

api.put('/admin/notes/:id', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const id = Number(c.req.param('id'))
  const body = await c.req.json<{ content?: string; tags?: unknown }>()
  if (!body.content?.trim()) return c.json({ error: '内容必填' }, 400)
  const existing = await c.env.DB.prepare('SELECT id FROM notes WHERE id = ?').bind(id).first()
  if (!existing) return c.json({ error: '便签不存在' }, 404)
  await c.env.DB.prepare(
    `UPDATE notes SET content = ?, updated_at = datetime('now') WHERE id = ?`,
  )
    .bind(body.content.trim(), id)
    .run()
  await setNoteTags(c.env.DB, id, body.tags)
  const note = await getNote(c.env.DB, id)
  return c.json({ note })
})

api.delete('/admin/notes/:id', async (c) => {
  const denied = await requireAuth(c)
  if (denied) return denied
  const id = Number(c.req.param('id'))
  await c.env.DB.prepare('DELETE FROM note_tags WHERE note_id = ?').bind(id).run()
  await c.env.DB.prepare('DELETE FROM notes WHERE id = ?').bind(id).run()
  await c.env.DB.prepare(
    `DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM note_tags)`,
  ).run()
  return c.json({ ok: true })
})

const app = new Hono<{ Bindings: Env }>()

app.use('/api/*', cors({ origin: (origin) => origin || '*', credentials: true }))

// 配置检查：公开接口，免登录，不依赖 D1 / 不校验 Cookie
app.get('/api/status', (c) =>
  c.json({
    adminConfigured: isAdminConfigured(c.env),
    dbConfigured: Boolean(c.env.DB),
  }),
)

app.route('/api', api)
app.all('*', (c) => {
  if (!c.env.ASSETS) {
    return c.json({ error: '静态资源未绑定' }, 500)
  }
  return c.env.ASSETS.fetch(c.req.raw)
})

export default app
