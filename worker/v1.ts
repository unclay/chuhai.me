import { Hono } from 'hono'
import { authenticateProjectToken, extractBearer } from './auth'
import { fail, ok } from './http'
import { writeLog } from './logs'
import { publicProject } from './projects'
import {
  batchCreateRecords,
  batchDeleteRecords,
  batchUpdateRecords,
  countRecords,
  createRecord,
  deleteRecord,
  getRecordRow,
  listRecords,
  publicRecord,
  updateRecord,
} from './records'
import { refreshProjectDescription } from './projects'
import { createTable, deleteTable, getTableRow, listTables, publicTable, updateTable } from './tables'
import type { AuthContext, Env } from './types'
import { AppError } from './errors'

type Variables = { requestId: string; auth: AuthContext }

const v1 = new Hono<{ Bindings: Env; Variables: Variables }>()

function parseFilter(query: Record<string, string>) {
  const filter: Record<string, string> = {}
  for (const [key, value] of Object.entries(query)) {
    const match = key.match(/^filter\[([A-Za-z_][A-Za-z0-9_]*)\]$/)
    if (match) filter[match[1]] = value
  }
  return filter
}

v1.use('*', async (c, next) => {
  try {
    if (!c.env.DB) throw new AppError('INTERNAL_ERROR', 'Database is not bound', 503)
    const auth = await authenticateProjectToken(c.env.DB, c.env, extractBearer(c.req.header('Authorization')))
    c.set('auth', auth)
    await next()
  } catch (err) {
    return fail(c, err)
  }
})

v1.get('/project', (c) => ok(c, { project: publicProject(c.get('auth').project) }))

v1.get('/tables', async (c) => {
  try {
    return ok(c, { tables: await listTables(c.env.DB!, c.get('auth').project.id) })
  } catch (err) {
    return fail(c, err)
  }
})

v1.post('/tables', async (c) => {
  try {
    const body = await c.req.json()
    const table = await createTable(c.env.DB!, c.get('auth').project.id, body)
    await refreshProjectDescription(c.env.DB!, c.get('auth').project.id)
    await writeLog(c.env.DB!, {
      source: 'rest',
      action: 'table.create',
      requestId: c.get('requestId'),
      success: true,
      projectId: c.get('auth').project.id,
      tokenId: c.get('auth').token.id,
      tableId: table.id,
    })
    return ok(c, { table }, 201)
  } catch (err) {
    return fail(c, err)
  }
})

v1.get('/tables/:table', async (c) => {
  try {
    return ok(c, { table: publicTable(await getTableRow(c.env.DB!, c.get('auth').project.id, c.req.param('table'))) })
  } catch (err) {
    return fail(c, err)
  }
})

v1.patch('/tables/:table', async (c) => {
  try {
    const body = await c.req.json()
    const table = await updateTable(c.env.DB!, c.get('auth').project.id, c.req.param('table'), body)
    await refreshProjectDescription(c.env.DB!, c.get('auth').project.id)
    return ok(c, { table })
  } catch (err) {
    return fail(c, err)
  }
})

v1.delete('/tables/:table', async (c) => {
  try {
    const result = await deleteTable(c.env.DB!, c.get('auth').project.id, c.req.param('table'))
    await refreshProjectDescription(c.env.DB!, c.get('auth').project.id)
    return ok(c, result)
  } catch (err) {
    return fail(c, err)
  }
})

v1.get('/tables/:table/records', async (c) => {
  try {
    const result = await listRecords(c.env.DB!, c.get('auth').project.id, c.req.param('table'), {
      limit: Number(c.req.query('limit') || 20),
      cursor: c.req.query('cursor') || undefined,
      filter: parseFilter(c.req.query()),
    })
    return ok(c, result)
  } catch (err) {
    return fail(c, err)
  }
})

v1.post('/tables/:table/records/batch', async (c) => {
  try {
    const body = await c.req.json<{ records?: unknown[] }>()
    return ok(c, await batchCreateRecords(c.env.DB!, c.get('auth').project.id, c.req.param('table'), body.records ?? []))
  } catch (err) {
    return fail(c, err)
  }
})

v1.patch('/tables/:table/records/batch', async (c) => {
  try {
    const body = await c.req.json<{ records?: { id?: string; data?: unknown }[] }>()
    return ok(c, await batchUpdateRecords(c.env.DB!, c.get('auth').project.id, c.req.param('table'), body.records ?? []))
  } catch (err) {
    return fail(c, err)
  }
})

v1.post('/tables/:table/records/batch-delete', async (c) => {
  try {
    const body = await c.req.json<{ ids?: string[] }>()
    return ok(c, await batchDeleteRecords(c.env.DB!, c.get('auth').project.id, c.req.param('table'), body.ids ?? []))
  } catch (err) {
    return fail(c, err)
  }
})

v1.post('/tables/:table/records', async (c) => {
  try {
    const body = await c.req.json<{ data?: unknown }>()
    const record = await createRecord(c.env.DB!, c.get('auth').project.id, c.req.param('table'), body.data ?? body)
    return ok(c, { record }, 201)
  } catch (err) {
    return fail(c, err)
  }
})

v1.get('/tables/:table/count', async (c) => {
  try {
    return ok(c, await countRecords(c.env.DB!, c.get('auth').project.id, c.req.param('table')))
  } catch (err) {
    return fail(c, err)
  }
})

v1.get('/tables/:table/records/:recordId', async (c) => {
  try {
    const table = await getTableRow(c.env.DB!, c.get('auth').project.id, c.req.param('table'))
    const record = await getRecordRow(c.env.DB!, c.get('auth').project.id, table.id, c.req.param('recordId'))
    return ok(c, { record: publicRecord(record) })
  } catch (err) {
    return fail(c, err)
  }
})

v1.patch('/tables/:table/records/:recordId', async (c) => {
  try {
    const body = await c.req.json<{ data?: unknown }>()
    const record = await updateRecord(
      c.env.DB!,
      c.get('auth').project.id,
      c.req.param('table'),
      c.req.param('recordId'),
      body.data ?? body,
      'patch',
    )
    return ok(c, { record })
  } catch (err) {
    return fail(c, err)
  }
})

v1.put('/tables/:table/records/:recordId', async (c) => {
  try {
    const body = await c.req.json<{ data?: unknown }>()
    const record = await updateRecord(
      c.env.DB!,
      c.get('auth').project.id,
      c.req.param('table'),
      c.req.param('recordId'),
      body.data ?? body,
      'replace',
    )
    return ok(c, { record })
  } catch (err) {
    return fail(c, err)
  }
})

v1.delete('/tables/:table/records/:recordId', async (c) => {
  try {
    return ok(
      c,
      await deleteRecord(c.env.DB!, c.get('auth').project.id, c.req.param('table'), c.req.param('recordId')),
    )
  } catch (err) {
    return fail(c, err)
  }
})

export default v1
