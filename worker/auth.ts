import { hmacHex, nowIso, randomId, timingSafeEqual } from './crypto'
import { AppError } from './errors'
import type { AuthContext, Env, GlobalTokenRow, McpAuthContext, ProjectRow, TokenRow } from './types'

export const SESSION_COOKIE = 'chuhai_admin'
export const CSRF_COOKIE = 'chuhai_csrf'
const SESSION_TTL_SEC = 60 * 60 * 24 * 7
const MAX_LOGIN_FAILURES = 8
const LOCK_MINUTES = 15

export function parseCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined
  const match = header.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`))
  return match?.[1]
}

export function extractBearer(header: string | undefined): string | undefined {
  const token = header?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim()
  return token || undefined
}

export function tokenHashSecret(env: Env): string {
  const secret = env.TOKEN_HASH_SECRET?.trim() || env.ADMIN_SECRET?.trim()
  if (!secret) throw new AppError('INTERNAL_ERROR', 'TOKEN_HASH_SECRET or ADMIN_SECRET is required', 503)
  return secret
}

export async function hashProjectToken(env: Env, token: string): Promise<string> {
  return hmacHex(tokenHashSecret(env), `project-token:${token}`)
}

export async function hashGlobalToken(env: Env, token: string): Promise<string> {
  return hmacHex(tokenHashSecret(env), `global-token:${token}`)
}

export async function hashSessionToken(env: Env, token: string): Promise<string> {
  const secret = env.ADMIN_SECRET?.trim()
  if (!secret) throw new AppError('INTERNAL_ERROR', 'ADMIN_SECRET is required', 503)
  return hmacHex(secret, `admin-session:${token}`)
}

function secureFlag(secure: boolean) {
  return secure ? '; Secure' : ''
}

export function sessionCookie(token: string, secure = true): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly${secureFlag(secure)}; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}`
}

export function csrfCookie(token: string, secure = true): string {
  return `${CSRF_COOKIE}=${token}; Path=/${secureFlag(secure)}; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}`
}

export function clearSessionCookie(secure = true): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly${secureFlag(secure)}; SameSite=Lax; Max-Age=0`
}

export function clearCsrfCookie(secure = true): string {
  return `${CSRF_COOKIE}=; Path=/${secureFlag(secure)}; SameSite=Lax; Max-Age=0`
}

export function adminConfigured(env: Env): boolean {
  return Boolean(env.ADMIN_PASSWORD?.trim() && env.ADMIN_SECRET?.trim())
}

export async function assertLoginAllowed(db: D1Database, ip: string) {
  const row = await db
    .prepare('SELECT failed_count, locked_until FROM login_attempts WHERE ip = ?')
    .bind(ip)
    .first<{ failed_count: number; locked_until: string | null }>()
  if (row?.locked_until && row.locked_until > nowIso()) {
    throw new AppError('RATE_LIMITED', 'Too many login attempts', 429)
  }
}

export async function recordLoginFailure(db: D1Database, ip: string) {
  const row = await db
    .prepare('SELECT failed_count FROM login_attempts WHERE ip = ?')
    .bind(ip)
    .first<{ failed_count: number }>()
  const failed = (row?.failed_count ?? 0) + 1
  const lockedUntil =
    failed >= MAX_LOGIN_FAILURES
      ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000).toISOString()
      : null
  await db
    .prepare(
      `INSERT INTO login_attempts (ip, failed_count, locked_until)
       VALUES (?, ?, ?)
       ON CONFLICT(ip) DO UPDATE SET failed_count = ?, locked_until = ?`,
    )
    .bind(ip, failed, lockedUntil, failed, lockedUntil)
    .run()
}

export async function clearLoginFailures(db: D1Database, ip: string) {
  await db.prepare('DELETE FROM login_attempts WHERE ip = ?').bind(ip).run()
}

export async function createAdminSession(db: D1Database, env: Env) {
  const token = randomId('sess_')
  const csrf = randomId('csrf_')
  const expires = new Date(Date.now() + SESSION_TTL_SEC * 1000).toISOString()
  await db
    .prepare(
      `INSERT INTO admin_sessions (id, token_hash, csrf_token, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(randomId('sid_'), await hashSessionToken(env, token), csrf, expires, nowIso())
    .run()
  return { token, csrf, expires }
}

export async function getAdminSession(db: D1Database, env: Env, cookieToken: string | undefined) {
  if (!cookieToken) return null
  const row = await db
    .prepare(
      `SELECT id, csrf_token, expires_at, revoked_at
       FROM admin_sessions WHERE token_hash = ?`,
    )
    .bind(await hashSessionToken(env, cookieToken))
    .first<{ id: string; csrf_token: string; expires_at: string; revoked_at: string | null }>()
  if (!row || row.revoked_at || row.expires_at <= nowIso()) return null
  return row
}

export async function revokeAdminSession(db: D1Database, env: Env, cookieToken: string | undefined) {
  if (!cookieToken) return
  await db
    .prepare(`UPDATE admin_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL`)
    .bind(nowIso(), await hashSessionToken(env, cookieToken))
    .run()
}

export function verifyAdminPassword(env: Env, password: string): boolean {
  const expected = env.ADMIN_PASSWORD ?? ''
  if (!expected || !password) return false
  return timingSafeEqual(password, expected)
}

export async function authenticateProjectToken(
  db: D1Database,
  env: Env,
  rawToken: string | undefined,
): Promise<AuthContext> {
  if (!rawToken) throw new AppError('AUTHENTICATION_FAILED', 'Missing project token', 401)
  if (!rawToken.startsWith('ch')) {
    throw new AppError('AUTHENTICATION_FAILED', 'Invalid project token', 401)
  }

  const token = await db
    .prepare(
      `SELECT id, project_id, name, token_prefix, token_hash, status, scopes, expires_at, last_used_at, created_at, revoked_at
       FROM project_tokens WHERE token_hash = ?`,
    )
    .bind(await hashProjectToken(env, rawToken))
    .first<TokenRow>()

  if (!token || token.status !== 'active' || token.revoked_at) {
    throw new AppError('AUTHENTICATION_FAILED', 'Invalid project token', 401)
  }
  if (token.expires_at && token.expires_at <= nowIso()) {
    throw new AppError('AUTHENTICATION_FAILED', 'Project token expired', 401)
  }

  const project = await db
    .prepare(
      `SELECT id, name, slug, description, user_note, status, created_at, updated_at, deleted_at
       FROM projects WHERE id = ?`,
    )
    .bind(token.project_id)
    .first<ProjectRow>()

  if (!project || project.deleted_at) {
    throw new AppError('AUTHENTICATION_FAILED', 'Invalid project token', 401)
  }
  if (project.status !== 'active') {
    throw new AppError('PROJECT_DISABLED', 'Project is disabled', 403)
  }

  await db
    .prepare('UPDATE project_tokens SET last_used_at = ? WHERE id = ?')
    .bind(nowIso(), token.id)
    .run()

  return { project, token }
}

export async function authenticateGlobalToken(
  db: D1Database,
  env: Env,
  rawToken: string | undefined,
): Promise<GlobalTokenRow> {
  if (!rawToken) throw new AppError('AUTHENTICATION_FAILED', 'Missing global token', 401)
  if (!rawToken.startsWith('chg_')) {
    throw new AppError('AUTHENTICATION_FAILED', 'Invalid global token', 401)
  }

  const token = await db
    .prepare(
      `SELECT id, name, token_prefix, token_hash, token_cipher, status, expires_at, last_used_at, created_at, revoked_at
       FROM global_tokens WHERE token_hash = ?`,
    )
    .bind(await hashGlobalToken(env, rawToken))
    .first<GlobalTokenRow>()

  if (!token || token.status !== 'active' || token.revoked_at) {
    throw new AppError('AUTHENTICATION_FAILED', 'Invalid global token', 401)
  }
  if (token.expires_at && token.expires_at <= nowIso()) {
    throw new AppError('AUTHENTICATION_FAILED', 'Global token expired', 401)
  }

  await db.prepare('UPDATE global_tokens SET last_used_at = ? WHERE id = ?').bind(nowIso(), token.id).run()
  return token
}

export async function authenticateMcpToken(
  db: D1Database,
  env: Env,
  rawToken: string | undefined,
): Promise<McpAuthContext> {
  if (rawToken?.startsWith('chg_')) {
    return { kind: 'global', token: await authenticateGlobalToken(db, env, rawToken) }
  }
  const auth = await authenticateProjectToken(db, env, rawToken)
  return { kind: 'project', project: auth.project, token: auth.token }
}
