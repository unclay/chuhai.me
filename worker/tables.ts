import { nowIso, randomId } from './crypto'
import { AppError } from './errors'
import { assertSlug, parseJsonObject, parseSchema } from './validate'
import type { TableRow } from './types'

export const MAX_PROJECT_TABLES = 12

const TABLE_SELECT =
  'SELECT id, project_id, name, slug, description, schema_json, settings_json, created_at, updated_at, deleted_at FROM data_tables'

export function publicTable(row: TableRow) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    schema: parseJsonObject(row.schema_json),
    settings: parseJsonObject(row.settings_json),
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export async function getTableRow(db: D1Database, projectId: string, tableKey: string) {
  const row = await db
    .prepare(
      `${TABLE_SELECT}
       WHERE project_id = ? AND deleted_at IS NULL AND (id = ? OR slug = ?)`,
    )
    .bind(projectId, tableKey, tableKey)
    .first<TableRow>()
  if (!row) throw new AppError('TABLE_NOT_FOUND', 'Table not found', 404)
  return row
}

export async function listTables(db: D1Database, projectId: string) {
  const rows = await db
    .prepare(`${TABLE_SELECT} WHERE project_id = ? AND deleted_at IS NULL ORDER BY created_at ASC`)
    .bind(projectId)
    .all<TableRow>()
  return (rows.results ?? []).map(publicTable)
}

export async function countProjectTables(db: D1Database, projectId: string) {
  const row = await db
    .prepare(`SELECT COUNT(*) AS count FROM data_tables WHERE project_id = ? AND deleted_at IS NULL`)
    .bind(projectId)
    .first<{ count: number }>()
  return row?.count ?? 0
}

export async function createTable(
  db: D1Database,
  projectId: string,
  input: { name?: string; slug?: string; description?: string; schema?: unknown; settings?: unknown },
) {
  const name = input.name?.trim()
  const slug = (input.slug?.trim() || name || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-')
  if (!name) throw new AppError('VALIDATION_ERROR', 'name is required')
  assertSlug(slug, 'slug')
  const schema = parseSchema(input.schema)
  const tableCount = await countProjectTables(db, projectId)
  if (tableCount >= MAX_PROJECT_TABLES) {
    throw new AppError('VALIDATION_ERROR', `A project can have at most ${MAX_PROJECT_TABLES} tables`)
  }
  const exists = await db
    .prepare(`SELECT id FROM data_tables WHERE project_id = ? AND slug = ? AND deleted_at IS NULL`)
    .bind(projectId, slug)
    .first()
  if (exists) throw new AppError('VALIDATION_ERROR', 'table slug already exists')
  const now = nowIso()
  const id = randomId('tbl_')
  await db
    .prepare(
      `INSERT INTO data_tables
       (id, project_id, name, slug, description, schema_json, settings_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      projectId,
      name,
      slug,
      input.description?.trim() ?? '',
      JSON.stringify(schema),
      JSON.stringify(input.settings && typeof input.settings === 'object' ? input.settings : {}),
      now,
      now,
    )
    .run()
  return publicTable(await getTableRow(db, projectId, id))
}

export async function updateTable(
  db: D1Database,
  projectId: string,
  tableKey: string,
  input: { name?: string; description?: string; schema?: unknown; settings?: unknown },
) {
  const current = await getTableRow(db, projectId, tableKey)
  const name = input.name?.trim() || current.name
  const description = input.description == null ? current.description : input.description.trim()
  const schema = input.schema === undefined ? parseJsonObject(current.schema_json) : parseSchema(input.schema)
  const settings =
    input.settings === undefined
      ? parseJsonObject(current.settings_json)
      : input.settings && typeof input.settings === 'object'
        ? input.settings
        : {}
  await db
    .prepare(
      `UPDATE data_tables
       SET name = ?, description = ?, schema_json = ?, settings_json = ?, updated_at = ?
       WHERE id = ? AND project_id = ?`,
    )
    .bind(name, description, JSON.stringify(schema), JSON.stringify(settings), nowIso(), current.id, projectId)
    .run()
  return publicTable(await getTableRow(db, projectId, current.id))
}

export async function deleteTable(db: D1Database, projectId: string, tableKey: string) {
  const current = await getTableRow(db, projectId, tableKey)
  const now = nowIso()
  await db
    .prepare(`UPDATE data_tables SET deleted_at = ?, updated_at = ? WHERE id = ? AND project_id = ?`)
    .bind(now, now, current.id, projectId)
    .run()
  return { ok: true }
}
