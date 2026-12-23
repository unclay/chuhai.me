import { nowIso, randomId } from './crypto'
import type { LogSource } from './types'

export async function writeLog(
  db: D1Database,
  input: {
    source: LogSource
    action: string
    requestId: string
    success: boolean
    projectId?: string | null
    tokenId?: string | null
    tableId?: string | null
    recordId?: string | null
    errorCode?: string | null
  },
) {
  await db
    .prepare(
      `INSERT INTO operation_logs
       (id, created_at, source, project_id, token_id, action, table_id, record_id, request_id, success, error_code)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      randomId('log_'),
      nowIso(),
      input.source,
      input.projectId ?? null,
      input.tokenId ?? null,
      input.action,
      input.tableId ?? null,
      input.recordId ?? null,
      input.requestId,
      input.success ? 1 : 0,
      input.errorCode ?? null,
    )
    .run()
}

export async function listLogs(db: D1Database, projectId: string, limit = 50) {
  const rows = await db
    .prepare(
      `SELECT id, created_at, source, project_id, token_id, action, table_id, record_id, request_id, success, error_code
       FROM operation_logs
       WHERE project_id = ?
       ORDER BY created_at DESC
       LIMIT ?`,
    )
    .bind(projectId, Math.min(Math.max(limit, 1), 100))
    .all()
  return rows.results ?? []
}
