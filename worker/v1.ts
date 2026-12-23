import { Hono } from 'hono'
import {
  createCollection,
  createRecord,
  deleteCollection,
  deleteRecord,
  getCollection,
  getRecord,
  listCollections,
  listRecords,
  updateCollection,
  updateRecord,
} from './collections'
import {
  createCategory,
  createLink,
  createNote,
  deleteCategory,
  deleteLink,
  deleteNote,
  getProjectByToken,
  listCategories,
  listLinks,
  listNav,
  listNotes,
  listTags,
  updateCategory,
  updateLink,
  updateNote,
} from './store'
import { extractApiToken } from './tokens'
import type { Env, ProjectRow } from './types'
import { StoreError } from './types'

type Variables = {
  project: ProjectRow
}

const v1 = new Hono<{ Bindings: Env; Variables: Variables }>()

function fail(err: unknown) {
  if (err instanceof StoreError) return { error: err.message, status: err.status }
  return { error: err instanceof Error ? err.message : '请求失败', status: 500 }
}

v1.use('*', async (c, next) => {
  const token = extractApiToken(
    {
      authorization: c.req.header('Authorization'),
      apiToken: c.req.header('X-API-Token'),
      apiKey: c.req.header('X-API-Key'),
      queryToken: c.req.query('token'),
    },
    'header',
  )
  if (!token) {
    return c.json({ error: '缺少 Token，请使用 Authorization: Bearer <token>，特殊情况可用 ?token=' }, 401)
  }
  const project = await getProjectByToken(c.env.DB!, token)
  if (!project) return c.json({ error: 'Token 无效' }, 401)
  c.set('project', project)
  await next()
})

v1.get('/project', (c) => {
  const project = c.get('project')
  return c.json({
    project: {
      id: project.id,
      name: project.name,
      slug: project.slug,
      is_default: Boolean(project.is_default),
    },
  })
})

v1.get('/nav', async (c) => {
  const categories = await listNav(c.env.DB!, c.get('project').id)
  return c.json({ categories })
})

v1.get('/categories', async (c) => {
  const categories = await listCategories(c.env.DB!, c.get('project').id)
  return c.json({ categories })
})

v1.post('/categories', async (c) => {
  try {
    const body = await c.req.json<{ name?: string; description?: string; sort_order?: number }>()
    const category = await createCategory(c.env.DB!, c.get('project').id, body)
    return c.json({ category }, 201)
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.put('/categories/:id', async (c) => {
  try {
    const body = await c.req.json<{ name?: string; description?: string; sort_order?: number }>()
    const category = await updateCategory(c.env.DB!, c.get('project').id, Number(c.req.param('id')), body)
    return c.json({ category })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.delete('/categories/:id', async (c) => {
  try {
    await deleteCategory(c.env.DB!, c.get('project').id, Number(c.req.param('id')))
    return c.json({ ok: true })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.get('/links', async (c) => {
  const links = await listLinks(c.env.DB!, c.get('project').id)
  return c.json({ links })
})

v1.post('/links', async (c) => {
  try {
    const body = await c.req.json<{
      category_id?: number
      name?: string
      description?: string
      url?: string
      icon?: string
      sort_order?: number
    }>()
    const link = await createLink(c.env.DB!, c.get('project').id, body)
    return c.json({ link }, 201)
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.put('/links/:id', async (c) => {
  try {
    const body = await c.req.json<{
      category_id?: number
      name?: string
      description?: string
      url?: string
      icon?: string
      sort_order?: number
    }>()
    const link = await updateLink(c.env.DB!, c.get('project').id, Number(c.req.param('id')), body)
    return c.json({ link })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.delete('/links/:id', async (c) => {
  try {
    await deleteLink(c.env.DB!, c.get('project').id, Number(c.req.param('id')))
    return c.json({ ok: true })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.get('/notes', async (c) => {
  const tag = c.req.query('tag')?.trim() || undefined
  const projectId = c.get('project').id
  const [notes, tags] = await Promise.all([
    listNotes(c.env.DB!, projectId, tag),
    listTags(c.env.DB!, projectId),
  ])
  return c.json({ notes, tags })
})

v1.post('/notes', async (c) => {
  try {
    const body = await c.req.json<{ content?: string; tags?: unknown }>()
    const note = await createNote(c.env.DB!, c.get('project').id, body)
    return c.json({ note }, 201)
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.put('/notes/:id', async (c) => {
  try {
    const body = await c.req.json<{ content?: string; tags?: unknown }>()
    const note = await updateNote(c.env.DB!, c.get('project').id, Number(c.req.param('id')), body)
    return c.json({ note })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.delete('/notes/:id', async (c) => {
  try {
    await deleteNote(c.env.DB!, c.get('project').id, Number(c.req.param('id')))
    return c.json({ ok: true })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.get('/collections', async (c) => {
  const collections = await listCollections(c.env.DB!, c.get('project').id)
  return c.json({ collections })
})

v1.post('/collections', async (c) => {
  try {
    const body = await c.req.json<{ name?: string; title?: string; schema?: unknown; fields?: unknown }>()
    const collection = await createCollection(c.env.DB!, c.get('project').id, body)
    return c.json({ collection }, 201)
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.get('/collections/:name', async (c) => {
  try {
    const collection = await getCollection(c.env.DB!, c.get('project').id, c.req.param('name'))
    return c.json({ collection })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.put('/collections/:name', async (c) => {
  try {
    const body = await c.req.json<{ title?: string; schema?: unknown; fields?: unknown }>()
    const collection = await updateCollection(c.env.DB!, c.get('project').id, c.req.param('name'), body)
    return c.json({ collection })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.delete('/collections/:name', async (c) => {
  try {
    await deleteCollection(c.env.DB!, c.get('project').id, c.req.param('name'))
    return c.json({ ok: true })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.get('/collections/:name/records', async (c) => {
  try {
    const filterRaw = c.req.query('filter')
    let filter: unknown
    if (filterRaw) {
      try {
        filter = JSON.parse(filterRaw)
      } catch {
        return c.json({ error: 'filter 必须是 JSON 对象' }, 400)
      }
    }
    const records = await listRecords(c.env.DB!, c.get('project').id, c.req.param('name'), {
      filter,
      q: c.req.query('q')?.trim() || undefined,
    })
    return c.json({ records })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.post('/collections/:name/records', async (c) => {
  try {
    const body = await c.req.json<{ data?: unknown }>()
    const record = await createRecord(
      c.env.DB!,
      c.get('project').id,
      c.req.param('name'),
      body.data ?? body,
    )
    return c.json({ record }, 201)
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.get('/collections/:name/records/:id', async (c) => {
  try {
    const record = await getRecord(
      c.env.DB!,
      c.get('project').id,
      c.req.param('name'),
      Number(c.req.param('id')),
    )
    return c.json({ record })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.put('/collections/:name/records/:id', async (c) => {
  try {
    const body = await c.req.json<{ data?: unknown }>()
    const record = await updateRecord(
      c.env.DB!,
      c.get('project').id,
      c.req.param('name'),
      Number(c.req.param('id')),
      body.data ?? body,
    )
    return c.json({ record })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

v1.delete('/collections/:name/records/:id', async (c) => {
  try {
    await deleteRecord(
      c.env.DB!,
      c.get('project').id,
      c.req.param('name'),
      Number(c.req.param('id')),
    )
    return c.json({ ok: true })
  } catch (err) {
    const { error, status } = fail(err)
    return c.json({ error }, status as 400)
  }
})

export default v1
