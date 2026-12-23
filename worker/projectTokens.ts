import { decryptSecret, encryptSecret, generateProjectToken, nowIso, randomId, tokenPrefix } from './crypto'
import { hashProjectToken, tokenHashSecret } from './auth'
import { AppError } from './errors'
import { getProject } from './projects'
import type { Env, TokenRow } from './types'

function publicToken(row: TokenRow, token?: string | null) {
  return {
    id: row.id,
    project_id: row.project_id,
    name: row.name,
    token_prefix: row.token_prefix,
    status: row.status,
    expires_at: row.expires_at,
    last_used_at: row.last_used_at,
    created_at: row.created_at,
    revoked_at: row.revoked_at,
    ...(token ? { token } : {}),
  }
}

export async function listProjectTokens(db: D1Database, env: Env, projectId: string) {
  await getProject(db, projectId)
  const rows = await db
    .prepare(
      `SELECT id, project_id, name, token_prefix, token_hash, token_cipher, status, scopes, expires_at, last_used_at, created_at, revoked_at
       FROM project_tokens WHERE project_id = ? ORDER BY created_at DESC`,
    )
    .bind(projectId)
    .all<TokenRow>()
  const secret = tokenHashSecret(env)
  const tokens = []
  for (const row of rows.results ?? []) {
    const plain = row.status === 'active' ? await decryptSecret(secret, row.token_cipher) : null
    tokens.push(publicToken(row, plain))
  }
  return tokens
}

export async function createProjectToken(
  db: D1Database,
  env: Env,
  projectId: string,
  input: { name?: string; expires_at?: string | null },
) {
  await getProject(db, projectId)
  const name = input.name?.trim() || 'default'
  const token = generateProjectToken()
  const now = nowIso()
  const id = randomId('tok_')
  await db
    .prepare(
      `INSERT INTO project_tokens
       (id, project_id, name, token_prefix, token_hash, token_cipher, status, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
    )
    .bind(
      id,
      projectId,
      name,
      tokenPrefix(token),
      await hashProjectToken(env, token),
      await encryptSecret(tokenHashSecret(env), token),
      input.expires_at ?? null,
      now,
    )
    .run()
  const row = await db
    .prepare(
      `SELECT id, project_id, name, token_prefix, token_hash, token_cipher, status, scopes, expires_at, last_used_at, created_at, revoked_at
       FROM project_tokens WHERE id = ?`,
    )
    .bind(id)
    .first<TokenRow>()
  if (!row) throw new AppError('INTERNAL_ERROR', 'Failed to create token', 500)
  return { ...publicToken(row), token }
}

export async function revokeProjectToken(db: D1Database, projectId: string, tokenId: string) {
  await getProject(db, projectId)
  const row = await db
    .prepare(`SELECT id, status FROM project_tokens WHERE id = ? AND project_id = ?`)
    .bind(tokenId, projectId)
    .first<{ id: string; status: string }>()
  if (!row) throw new AppError('TOKEN_NOT_FOUND', 'Token not found', 404)
  await db
    .prepare(`UPDATE project_tokens SET status = 'revoked', revoked_at = ? WHERE id = ?`)
    .bind(nowIso(), tokenId)
    .run()
  return { ok: true }
}

export async function deleteProjectToken(db: D1Database, projectId: string, tokenId: string) {
  await getProject(db, projectId)
  const row = await db
    .prepare(`SELECT id, status FROM project_tokens WHERE id = ? AND project_id = ?`)
    .bind(tokenId, projectId)
    .first<{ id: string; status: string }>()
  if (!row) throw new AppError('TOKEN_NOT_FOUND', 'Token not found', 404)
  if (row.status !== 'revoked') {
    throw new AppError('VALIDATION_ERROR', 'Only revoked tokens can be deleted')
  }
  await db.prepare(`DELETE FROM project_tokens WHERE id = ? AND project_id = ?`).bind(tokenId, projectId).run()
  return { ok: true }
}
