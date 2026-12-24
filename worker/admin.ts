import { Hono } from 'hono'
import {
  adminConfigured,
  assertLoginAllowed,
  clearCsrfCookie,
  clearLoginFailures,
  clearSessionCookie,
  createAdminSession,
  CSRF_COOKIE,
  csrfCookie,
  getAdminSession,
  parseCookie,
  recordLoginFailure,
  revokeAdminSession,
  SESSION_COOKIE,
  sessionCookie,
  verifyAdminPassword,
} from './auth'
import { fail, ok, clientIp } from './http'
import { listLogs } from './logs'
import {
  createProject,
  deleteProject,
  getProject,
  listProjects,
  publicProject,
  refreshProjectDescription,
  updateProject,
} from './projects'
import { createGlobalToken, deleteGlobalToken, listGlobalTokens, revokeGlobalToken } from './globalTokens'
import { createProjectToken, deleteProjectToken, listProjectTokens, revokeProjectToken } from './projectTokens'
import { listTables } from './tables'
import type { Env } from './types'
import { AppError } from './errors'

type Variables = { requestId: string }

const admin = new Hono<{ Bindings: Env; Variables: Variables }>()

async function requireAdmin(c: { req: { header: (name: string) => string | undefined }; env: Env }) {
  if (!c.env.DB) throw new AppError('INTERNAL_ERROR', 'Database is not bound', 503)
  if (!adminConfigured(c.env)) throw new AppError('INTERNAL_ERROR', 'ADMIN_PASSWORD and ADMIN_SECRET are required', 503)
  const session = await getAdminSession(c.env.DB, c.env, parseCookie(c.req.header('Cookie') ?? null, SESSION_COOKIE))
  if (!session) throw new AppError('AUTHENTICATION_FAILED', 'Admin login required', 401)
  return session
}

function requireCsrf(
  c: { req: { header: (name: string) => string | undefined; method: string } },
  csrfToken: string,
) {
  if (c.req.method === 'GET' || c.req.method === 'HEAD') return
  const header = c.req.header('X-CSRF-Token')
  const cookie = parseCookie(c.req.header('Cookie') ?? null, CSRF_COOKIE)
  if (!header || !cookie || header !== csrfToken || cookie !== csrfToken) {
    throw new AppError('AUTHENTICATION_FAILED', 'Invalid CSRF token', 403)
  }
}

admin.post('/login', async (c) => {
  try {
    if (!c.env.DB) throw new AppError('INTERNAL_ERROR', 'Database is not bound', 503)
    if (!adminConfigured(c.env)) throw new AppError('INTERNAL_ERROR', 'ADMIN_PASSWORD and ADMIN_SECRET are required', 503)
    const ip = clientIp(c)
    await assertLoginAllowed(c.env.DB, ip)
    const body = await c.req.json<{ password?: string }>().catch(() => ({} as { password?: string }))
    if (!verifyAdminPassword(c.env, body.password ?? '')) {
      await recordLoginFailure(c.env.DB, ip)
      throw new AppError('AUTHENTICATION_FAILED', 'Invalid password', 401)
    }
    await clearLoginFailures(c.env.DB, ip)
    const session = await createAdminSession(c.env.DB, c.env)
    const secure = new URL(c.req.url).protocol === 'https:'
    c.header('Set-Cookie', sessionCookie(session.token, secure))
    c.header('Set-Cookie', csrfCookie(session.csrf, secure), { append: true })
    return ok(c, { authenticated: true, csrf_token: session.csrf })
  } catch (err) {
    return fail(c, err)
  }
})

admin.post('/logout', async (c) => {
  try {
    if (!c.env.DB) throw new AppError('INTERNAL_ERROR', 'Database is not bound', 503)
    await revokeAdminSession(c.env.DB, c.env, parseCookie(c.req.header('Cookie') ?? null, SESSION_COOKIE))
    const secure = new URL(c.req.url).protocol === 'https:'
    c.header('Set-Cookie', clearSessionCookie(secure))
    c.header('Set-Cookie', clearCsrfCookie(secure), { append: true })
    return ok(c, { authenticated: false })
  } catch (err) {
    return fail(c, err)
  }
})

admin.get('/session', async (c) => {
  try {
    if (!adminConfigured(c.env)) return ok(c, { authenticated: false, adminConfigured: false })
    if (!c.env.DB) throw new AppError('INTERNAL_ERROR', 'Database is not bound', 503)
    const session = await getAdminSession(c.env.DB, c.env, parseCookie(c.req.header('Cookie') ?? null, SESSION_COOKIE))
    return ok(c, {
      authenticated: Boolean(session),
      adminConfigured: true,
      csrf_token: session?.csrf_token ?? null,
    })
  } catch (err) {
    return fail(c, err)
  }
})

admin.use('*', async (c, next) => {
  if (c.req.path.endsWith('/login') || c.req.path.endsWith('/logout') || c.req.path.endsWith('/session')) {
    await next()
    return
  }
  try {
    const session = await requireAdmin(c)
    requireCsrf(c, session.csrf_token)
    await next()
  } catch (err) {
    return fail(c, err)
  }
})

admin.get('/global-tokens', async (c) => {
  try {
    return ok(c, { tokens: await listGlobalTokens(c.env.DB!, c.env) })
  } catch (err) {
    return fail(c, err)
  }
})

admin.post('/global-tokens', async (c) => {
  try {
    const body = await c.req.json<{ name?: string; expires_at?: string | null }>().catch(() => ({}))
    return ok(c, { token: await createGlobalToken(c.env.DB!, c.env, body) }, 201)
  } catch (err) {
    return fail(c, err)
  }
})

admin.post('/global-tokens/:tokenId/revoke', async (c) => {
  try {
    return ok(c, await revokeGlobalToken(c.env.DB!, c.req.param('tokenId')))
  } catch (err) {
    return fail(c, err)
  }
})

admin.delete('/global-tokens/:tokenId', async (c) => {
  try {
    return ok(c, await deleteGlobalToken(c.env.DB!, c.req.param('tokenId')))
  } catch (err) {
    return fail(c, err)
  }
})

admin.get('/projects', async (c) => {
  try {
    return ok(c, { projects: await listProjects(c.env.DB!) })
  } catch (err) {
    return fail(c, err)
  }
})

admin.post('/projects', async (c) => {
  try {
    const body = await c.req.json<{ name?: string; slug?: string; description?: string; user_note?: string }>()
    return ok(c, { project: await createProject(c.env.DB!, body) }, 201)
  } catch (err) {
    return fail(c, err)
  }
})

admin.get('/projects/:id', async (c) => {
  try {
    return ok(c, { project: publicProject(await getProject(c.env.DB!, c.req.param('id'))) })
  } catch (err) {
    return fail(c, err)
  }
})

admin.patch('/projects/:id', async (c) => {
  try {
    const body = await c.req.json<{ name?: string; description?: string; user_note?: string; status?: string }>()
    return ok(c, { project: await updateProject(c.env.DB!, c.req.param('id'), body) })
  } catch (err) {
    return fail(c, err)
  }
})

admin.post('/projects/:id/refresh-description', async (c) => {
  try {
    return ok(c, { project: await refreshProjectDescription(c.env.DB!, c.req.param('id')) })
  } catch (err) {
    return fail(c, err)
  }
})

admin.delete('/projects/:id', async (c) => {
  try {
    await deleteProject(c.env.DB!, c.req.param('id'))
    return ok(c, { ok: true })
  } catch (err) {
    return fail(c, err)
  }
})

admin.get('/projects/:id/tokens', async (c) => {
  try {
    return ok(c, { tokens: await listProjectTokens(c.env.DB!, c.env, c.req.param('id')) })
  } catch (err) {
    return fail(c, err)
  }
})

admin.post('/projects/:id/tokens', async (c) => {
  try {
    const body = await c.req.json<{ name?: string; expires_at?: string | null }>().catch(() => ({}))
    return ok(c, { token: await createProjectToken(c.env.DB!, c.env, c.req.param('id'), body) }, 201)
  } catch (err) {
    return fail(c, err)
  }
})

admin.post('/projects/:id/tokens/:tokenId/revoke', async (c) => {
  try {
    return ok(c, await revokeProjectToken(c.env.DB!, c.req.param('id'), c.req.param('tokenId')))
  } catch (err) {
    return fail(c, err)
  }
})

admin.delete('/projects/:id/tokens/:tokenId', async (c) => {
  try {
    return ok(c, await deleteProjectToken(c.env.DB!, c.req.param('id'), c.req.param('tokenId')))
  } catch (err) {
    return fail(c, err)
  }
})

admin.get('/projects/:id/tables', async (c) => {
  try {
    await getProject(c.env.DB!, c.req.param('id'))
    return ok(c, { tables: await listTables(c.env.DB!, c.req.param('id')) })
  } catch (err) {
    return fail(c, err)
  }
})

admin.get('/projects/:id/logs', async (c) => {
  try {
    await getProject(c.env.DB!, c.req.param('id'))
    const limit = Number(c.req.query('limit') || 50)
    return ok(c, { logs: await listLogs(c.env.DB!, c.req.param('id'), limit) })
  } catch (err) {
    return fail(c, err)
  }
})

export default admin
