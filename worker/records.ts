import { nowIso, randomId } from './crypto'
import { AppError } from './errors'
import { getTableRow } from './tables'
import { assertFieldName, parseJsonObject, parseSchema, validateRecordData } from './validate'
import type { RecordRow } from './types'

const RECORD_SELECT =
  'SELECT id, project_id, table_id, data, created_at, updated_at, deleted_at FROM data_records'

export function publicRecord(row: RecordRow) {
  return {
    id: row.id,
    table_id: row.table_id,
    data: parseJsonObject(row.data),
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

function clampLimit(limit?: number) {
  if (!limit || !Number.isFinite(limit)) return 20
  return Math.min(Math.max(Math.floor(limit), 1), 100)
}

export async function getRecordRow(
  db: D1Database,
  projectId: string,
  tableId: string,
  recordId: string,
) {
  const row = await db
    .prepare(
      `${RECORD_SELECT}
       WHERE id = ? AND project_id = ? AND table_id = ? AND deleted_at IS NULL`,
    )
    .bind(recordId, projectId, tableId)
    .first<RecordRow>()
  if (!row) throw new AppError('RECORD_NOT_FOUND', 'Record not found', 404)
  return row
}

export async function listRecords(
  db: D1Database,
  projectId: string,
  tableKey: string,
  options: { limit?: number; cursor?: string; filter?: Record<string, string> } = {},
) {
  const table = await getTableRow(db, projectId, tableKey)
  const limit = clampLimit(options.limit)
  const binds: unknown[] = [projectId, table.id]
  let sql = `${RECORD_SELECT} WHERE project_id = ? AND table_id = ? AND deleted_at IS NULL`

  if (options.cursor) {
    sql += ' AND (created_at < ? OR (created_at = ? AND id < ?))'
    const [createdAt, id] = options.cursor.split('|')
    if (!createdAt || !id) throw new AppError('VALIDATION_ERROR', 'Invalid cursor')
    binds.push(createdAt, createdAt, id)
  }

  if (options.filter) {
    for (const [field, value] of Object.entries(options.filter)) {
      assertFieldName(field)
      sql += ` AND CAST(json_extract(data, ?) AS TEXT) = ?`
      binds.push(`$.${field}`, value)
    }
  }

  sql += ' ORDER BY created_at DESC, id DESC LIMIT ?'
  binds.push(limit + 1)

  const rows = await db.prepare(sql).bind(...binds).all<RecordRow>()
  const list = rows.results ?? []
  const hasMore = list.length > limit
  const page = hasMore ? list.slice(0, limit) : list
  const last = page[page.length - 1]
  return {
    records: page.map(publicRecord),
    next_cursor: hasMore && last ? `${last.created_at}|${last.id}` : null,
  }
}

export async function countRecords(db: D1Database, projectId: string, tableKey: string) {
  const table = await getTableRow(db, projectId, tableKey)
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS count FROM data_records
       WHERE project_id = ? AND table_id = ? AND deleted_at IS NULL`,
    )
    .bind(projectId, table.id)
    .first<{ count: number }>()
  return { count: row?.count ?? 0 }
}

export async function createRecord(
  db: D1Database,
  projectId: string,
  tableKey: string,
  data: unknown,
) {
  const table = await getTableRow(db, projectId, tableKey)
  const schema = parseSchema(table.schema_json)
  const valid = validateRecordData(schema, data, 'create')
  const now = nowIso()
  const id = randomId('rec_')
  await db
    .prepare(
      `INSERT INTO data_records (id, project_id, table_id, data, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, projectId, table.id, JSON.stringify(valid), now, now)
    .run()
  return publicRecord(await getRecordRow(db, projectId, table.id, id))
}

export async function updateRecord(
  db: D1Database,
  projectId: string,
  tableKey: string,
  recordId: string,
  data: unknown,
  mode: 'patch' | 'replace',
) {
  const table = await getTableRow(db, projectId, tableKey)
  const current = await getRecordRow(db, projectId, table.id, recordId)
  const schema = parseSchema(table.schema_json)
  const valid = validateRecordData(schema, data, mode, parseJsonObject(current.data))
  await db
    .prepare(
      `UPDATE data_records SET data = ?, updated_at = ?
       WHERE id = ? AND project_id = ? AND table_id = ?`,
    )
    .bind(JSON.stringify(valid), nowIso(), recordId, projectId, table.id)
    .run()
  return publicRecord(await getRecordRow(db, projectId, table.id, recordId))
}

export async function deleteRecord(
  db: D1Database,
  projectId: string,
  tableKey: string,
  recordId: string,
) {
  const table = await getTableRow(db, projectId, tableKey)
  await getRecordRow(db, projectId, table.id, recordId)
  await db
    .prepare(
      `UPDATE data_records SET deleted_at = ?, updated_at = ?
       WHERE id = ? AND project_id = ? AND table_id = ?`,
    )
    .bind(nowIso(), nowIso(), recordId, projectId, table.id)
    .run()
  return { ok: true }
}

const BATCH_LIMIT = 100

export async function batchCreateRecords(
  db: D1Database,
  projectId: string,
  tableKey: string,
  items: unknown[],
) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('VALIDATION_ERROR', 'records is required')
  }
  if (items.length > BATCH_LIMIT) {
    throw new AppError('VALIDATION_ERROR', `batch limit is ${BATCH_LIMIT}`)
  }
  const created: ReturnType<typeof publicRecord>[] = []
  const failed: { index: number; error: string }[] = []
  for (let i = 0; i < items.length; i++) {
    try {
      const item = items[i]
      const data = item && typeof item === 'object' && 'data' in (item as object) ? (item as { data: unknown }).data : item
      created.push(await createRecord(db, projectId, tableKey, data))
    } catch (err) {
      failed.push({ index: i, error: err instanceof Error ? err.message : 'failed' })
    }
  }
  return { created: created.length, failed: failed.length, records: created, errors: failed }
}

export async function batchUpdateRecords(
  db: D1Database,
  projectId: string,
  tableKey: string,
  items: { id?: string; data?: unknown }[],
) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('VALIDATION_ERROR', 'records is required')
  }
  if (items.length > BATCH_LIMIT) {
    throw new AppError('VALIDATION_ERROR', `batch limit is ${BATCH_LIMIT}`)
  }
  const updated: ReturnType<typeof publicRecord>[] = []
  const failed: { index: number; error: string }[] = []
  for (let i = 0; i < items.length; i++) {
    try {
      const id = items[i]?.id
      if (!id) throw new AppError('VALIDATION_ERROR', 'id is required')
      updated.push(await updateRecord(db, projectId, tableKey, id, items[i].data, 'patch'))
    } catch (err) {
      failed.push({ index: i, error: err instanceof Error ? err.message : 'failed' })
    }
  }
  return { updated: updated.length, failed: failed.length, records: updated, errors: failed }
}

export async function batchDeleteRecords(
  db: D1Database,
  projectId: string,
  tableKey: string,
  ids: string[],
) {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new AppError('VALIDATION_ERROR', 'ids is required')
  }
  if (ids.length > BATCH_LIMIT) {
    throw new AppError('VALIDATION_ERROR', `batch limit is ${BATCH_LIMIT}`)
  }
  let deleted = 0
  const failed: { index: number; error: string }[] = []
  for (let i = 0; i < ids.length; i++) {
    try {
      await deleteRecord(db, projectId, tableKey, ids[i])
      deleted += 1
    } catch (err) {
      failed.push({ index: i, error: err instanceof Error ? err.message : 'failed' })
    }
  }
  return { deleted, failed: failed.length, errors: failed }
}
