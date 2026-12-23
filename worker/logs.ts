import { nowIso, randomId } from './crypto'
import type { LogSource } from './types'

export const PROJECT_LOG_LIMIT = 10000
const PRUNE_EVERY_WRITES = 50
const pruneTicks = new Map<string, number>()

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

  if (!input.projectId) return
  const ticks = (pruneTicks.get(input.projectId) ?? 0) + 1
  pruneTicks.set(input.projectId, ticks)
  if (ticks % PRUNE_EVERY_WRITES !== 0) return
  try {
    await pruneProjectLogs(db, input.projectId)
  } catch {
    // 日志清理失败不影响主流程
  }
}

export async function pruneProjectLogs(db: D1Database, projectId: string) {
  await db
    .prepare(
      `DELETE FROM operation_logs
       WHERE project_id = ?
         AND id IN (
           SELECT id FROM operation_logs
           WHERE project_id = ?
           ORDER BY created_at DESC, id DESC
           LIMIT 1000000 OFFSET ?
         )`,
    )
    .bind(projectId, projectId, PROJECT_LOG_LIMIT)
    .run()
}

export async function listLogs(db: D1Database, projectId: string, limit = 50) {
  try {
    await pruneProjectLogs(db, projectId)
  } catch {
    // 查看日志时尽量清理，失败仍返回现有记录
  }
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
