import { decryptSecret, encryptSecret, generateGlobalToken, nowIso, randomId, tokenPrefix } from './crypto'
import { hashGlobalToken, tokenHashSecret } from './auth'
import { AppError } from './errors'
import type { Env, GlobalTokenRow } from './types'

function publicToken(row: GlobalTokenRow, token?: string | null) {
  return {
    id: row.id,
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

export async function listGlobalTokens(db: D1Database, env: Env) {
  const rows = await db
    .prepare(
      `SELECT id, name, token_prefix, token_hash, token_cipher, status, expires_at, last_used_at, created_at, revoked_at
       FROM global_tokens ORDER BY created_at DESC`,
    )
    .all<GlobalTokenRow>()
  const secret = tokenHashSecret(env)
  const tokens = []
  for (const row of rows.results ?? []) {
    const plain = row.status === 'active' ? await decryptSecret(secret, row.token_cipher) : null
    tokens.push(publicToken(row, plain))
  }
  return tokens
}

export async function createGlobalToken(db: D1Database, env: Env, input: { name?: string; expires_at?: string | null }) {
  const name = input.name?.trim() || 'admin'
  const token = generateGlobalToken()
  const now = nowIso()
  const id = randomId('gtk_')
  await db
    .prepare(
      `INSERT INTO global_tokens
       (id, name, token_prefix, token_hash, token_cipher, status, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
    )
    .bind(
      id,
      name,
      tokenPrefix(token),
      await hashGlobalToken(env, token),
      await encryptSecret(tokenHashSecret(env), token),
      input.expires_at ?? null,
      now,
    )
    .run()
  const row = await db
    .prepare(
      `SELECT id, name, token_prefix, token_hash, token_cipher, status, expires_at, last_used_at, created_at, revoked_at
       FROM global_tokens WHERE id = ?`,
    )
    .bind(id)
    .first<GlobalTokenRow>()
  if (!row) throw new AppError('INTERNAL_ERROR', 'Failed to create global token', 500)
  return { ...publicToken(row), token }
}

export async function revokeGlobalToken(db: D1Database, tokenId: string) {
  const row = await db.prepare(`SELECT id, status FROM global_tokens WHERE id = ?`).bind(tokenId).first<{ id: string; status: string }>()
  if (!row) throw new AppError('TOKEN_NOT_FOUND', 'Token not found', 404)
  await db.prepare(`UPDATE global_tokens SET status = 'revoked', revoked_at = ? WHERE id = ?`).bind(nowIso(), tokenId).run()
  return { ok: true }
}

export async function deleteGlobalToken(db: D1Database, tokenId: string) {
  const row = await db.prepare(`SELECT id, status FROM global_tokens WHERE id = ?`).bind(tokenId).first<{ id: string; status: string }>()
  if (!row) throw new AppError('TOKEN_NOT_FOUND', 'Token not found', 404)
  if (row.status !== 'revoked') {
    throw new AppError('VALIDATION_ERROR', 'Only revoked tokens can be deleted')
  }
  await db.prepare(`DELETE FROM global_tokens WHERE id = ?`).bind(tokenId).run()
  return { ok: true }
}
