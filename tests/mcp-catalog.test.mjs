import test from 'node:test'
import assert from 'node:assert/strict'

const BASE = process.env.ENGINE_URL || 'http://127.0.0.1:8788'
const PASSWORD = process.env.ADMIN_PASSWORD || 'admin123'

async function json(path, init) {
  const res = await fetch(`${BASE}${path}`, init)
  const body = await res.json()
  return { res, body }
}

async function mcp(token, catalog, payload) {
  const url = new URL(`${BASE}/mcp`)
  url.searchParams.set('token', token)
  if (catalog) url.searchParams.set('catalog', catalog)
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  })
  return { res, body: await res.json() }
}

test('mcp catalogs and table limits', async (t) => {
  const health = await json('/health')
  if (!health.res.ok) {
    t.skip('local engine is not running')
    return
  }

  const login = await fetch(`${BASE}/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: PASSWORD }),
  })
  const loginBody = await login.json()
  assert.equal(loginBody.success, true)
  const cookie = login.headers.getSetCookie?.().join('; ') || login.headers.get('set-cookie')
  const csrf = loginBody.data.csrf_token
  const adminHeaders = {
    'Content-Type': 'application/json',
    Cookie: cookie,
    'X-CSRF-Token': csrf,
  }

  const project = await json('/admin/projects', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ name: 'MCP Catalog', slug: `mcp-cat-${Date.now()}`, description: 'MCP catalog test project' }),
  })
  assert.equal(project.body.success, true)

  const tokenRes = await json(`/admin/projects/${project.body.data.project.id}/tokens`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ name: 'mcp' }),
  })
  const token = tokenRes.body.data.token.token

  const invalid = await mcp(token, 'used', { jsonrpc: '2.0', id: 1, method: 'tools/list' })
  assert.equal(invalid.res.status, 400)

  const created = await json('/v1/tables', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Todos',
      slug: 'todos',
      schema: { title: { type: 'string', required: true } },
    }),
  })
  assert.equal(created.body.success, true)

  const engineList = await mcp(token, '', { jsonrpc: '2.0', id: 2, method: 'tools/list' })
  const engineNames = engineList.body.result.tools.map((tool) => tool.name)
  assert.equal(engineNames.includes('create_table'), true)
  assert.equal(engineNames.includes('todos_create'), false)

  const tableList = await mcp(token, 'tables', { jsonrpc: '2.0', id: 3, method: 'tools/list' })
  const tableNames = tableList.body.result.tools.map((tool) => tool.name)
  assert.equal(tableNames.includes('create_table'), false)
  assert.equal(tableNames.includes('list_tables'), true)
  assert.equal(tableNames.includes('todos_create'), true)
  assert.equal(tableNames.includes('todos_list'), true)

  const createdRecord = await mcp(token, 'tables', {
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: { name: 'todos_create', arguments: { data: { title: 'from-table-catalog' } } },
  })
  assert.equal(createdRecord.body.result.isError, false)

  for (let i = 2; i <= 12; i++) {
    const extra = await json('/v1/tables', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `T${i}`, slug: `t${i}` }),
    })
    assert.equal(extra.body.success, true)
  }

  const overflow = await json('/v1/tables', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'T13', slug: 't13' }),
  })
  assert.equal(overflow.body.success, false)
  assert.match(overflow.body.error.message, /at most 12 tables/)
})
