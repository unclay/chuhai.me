import test from 'node:test'
import assert from 'node:assert/strict'

const BASE = process.env.ENGINE_URL || 'http://127.0.0.1:8788'
const PASSWORD = process.env.ADMIN_PASSWORD || 'admin123'

async function json(path, init) {
  const res = await fetch(`${BASE}${path}`, init)
  const body = await res.json()
  return { res, body }
}

test('project isolation and token auth', async (t) => {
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

  const slugA = `iso-a-${Date.now()}`
  const slugB = `iso-b-${Date.now()}`
  const projectA = await json('/admin/projects', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ name: 'A', slug: slugA, description: 'isolation project A' }),
  })
  const projectB = await json('/admin/projects', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ name: 'B', slug: slugB, description: 'isolation project B' }),
  })
  assert.equal(projectA.body.success, true)
  assert.equal(projectB.body.success, true)

  const tokenA = await json(`/admin/projects/${projectA.body.data.project.id}/tokens`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ name: 'a' }),
  })
  const tokenB = await json(`/admin/projects/${projectB.body.data.project.id}/tokens`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ name: 'b' }),
  })
  const rawA = tokenA.body.data.token.token
  const rawB = tokenB.body.data.token.token

  const tableA = await json('/v1/tables', {
    method: 'POST',
    headers: { Authorization: `Bearer ${rawA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Todos',
      slug: 'todos',
      schema: { title: { type: 'string', required: true } },
    }),
  })
  assert.equal(tableA.body.success, true)

  const recordA = await json('/v1/tables/todos/records', {
    method: 'POST',
    headers: { Authorization: `Bearer ${rawA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: { title: 'only-a' } }),
  })
  assert.equal(recordA.body.success, true)

  const listB = await json('/v1/tables', {
    headers: { Authorization: `Bearer ${rawB}` },
  })
  assert.equal(listB.body.data.tables.length, 0)

  const steal = await json(`/v1/tables/todos/records/${recordA.body.data.record.id}`, {
    headers: { Authorization: `Bearer ${rawB}` },
  })
  assert.equal(steal.res.status, 404)

  const noAuth = await json('/v1/project')
  assert.equal(noAuth.res.status, 401)
})
