import { StoreError } from './types'

export const FIELD_TYPES = ['text', 'number', 'boolean', 'date', 'enum', 'json'] as const
export type FieldType = (typeof FIELD_TYPES)[number]

export type FieldDef = {
  name: string
  type: FieldType
  required?: boolean
  options?: string[]
  description?: string
}

export type CollectionSchema = {
  fields: FieldDef[]
}

export type CollectionRow = {
  id: number
  project_id: number
  name: string
  title: string
  schema_json: string
  created_at: string
  updated_at: string
}

export type RecordRow = {
  id: number
  project_id: number
  collection_id: number
  data_json: string
  created_at: string
  updated_at: string
}

export type CollectionPublic = {
  id: number
  name: string
  title: string
  schema: CollectionSchema
  created_at: string
  updated_at: string
}

export type RecordPublic = {
  id: number
  collection: string
  data: Record<string, unknown>
  created_at: string
  updated_at: string
}

const NAME_RE = /^[a-z][a-z0-9_]{0,62}$/
const FIELD_RE = /^[a-z][a-z0-9_]{0,62}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function assertCollectionName(name: string) {
  if (!NAME_RE.test(name)) {
    throw new StoreError('集合名只能用小写字母开头，包含小写字母、数字和下划线')
  }
}

function parseSchema(input: unknown): CollectionSchema {
  const raw = typeof input === 'string' ? JSON.parse(input) : input
  const fieldsInput = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { fields?: unknown }).fields)
      ? (raw as { fields: unknown[] }).fields
      : null
  if (!fieldsInput || fieldsInput.length === 0) {
    throw new StoreError('schema.fields 至少要有一个字段')
  }

  const seen = new Set<string>()
  const fields: FieldDef[] = fieldsInput.map((item, index) => {
    if (!item || typeof item !== 'object') throw new StoreError(`第 ${index + 1} 个字段无效`)
    const field = item as Record<string, unknown>
    const name = String(field.name ?? '').trim()
    const type = String(field.type ?? '').trim() as FieldType
    if (!FIELD_RE.test(name)) throw new StoreError(`字段名无效: ${name || '(空)'}`)
    if (!FIELD_TYPES.includes(type)) throw new StoreError(`字段 ${name} 的类型无效`)
    if (seen.has(name)) throw new StoreError(`字段名重复: ${name}`)
    seen.add(name)
    const options = Array.isArray(field.options)
      ? [...new Set(field.options.map((option) => String(option).trim()).filter(Boolean))]
      : undefined
    if (type === 'enum' && (!options || options.length === 0)) {
      throw new StoreError(`枚举字段 ${name} 需要 options`)
    }
    return {
      name,
      type,
      required: Boolean(field.required),
      ...(options ? { options } : {}),
      ...(typeof field.description === 'string' && field.description.trim()
        ? { description: field.description.trim() }
        : {}),
    }
  })

  return { fields }
}

function parseData(raw: string): Record<string, unknown> {
  try {
    const value = JSON.parse(raw) as unknown
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    return value as Record<string, unknown>
  } catch {
    return {}
  }
}

function isEmpty(value: unknown) {
  return value === undefined || value === null || value === ''
}

function normalizeValue(field: FieldDef, value: unknown): unknown {
  if (isEmpty(value)) return undefined
  switch (field.type) {
    case 'text':
    case 'date':
    case 'enum':
      return String(value)
    case 'number': {
      const num = typeof value === 'number' ? value : Number(value)
      if (!Number.isFinite(num)) throw new StoreError(`字段 ${field.name} 必须是数字`)
      return num
    }
    case 'boolean': {
      if (typeof value === 'boolean') return value
      if (value === 'true' || value === 1 || value === '1') return true
      if (value === 'false' || value === 0 || value === '0') return false
      throw new StoreError(`字段 ${field.name} 必须是布尔值`)
    }
    case 'json':
      if (typeof value === 'string') {
        try {
          return JSON.parse(value)
        } catch {
          throw new StoreError(`字段 ${field.name} 必须是 JSON`)
        }
      }
      return value
    default:
      return value
  }
}

export function validateRecordData(
  schema: CollectionSchema,
  input: unknown,
  partial = false,
  existing: Record<string, unknown> = {},
): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new StoreError('记录 data 必须是对象')
  }
  const source = input as Record<string, unknown>
  const next: Record<string, unknown> = partial ? { ...existing } : {}

  for (const key of Object.keys(source)) {
    if (!schema.fields.some((field) => field.name === key)) {
      throw new StoreError(`未知字段: ${key}`)
    }
  }

  for (const field of schema.fields) {
    const hasKey = Object.prototype.hasOwnProperty.call(source, field.name)
    const raw = hasKey ? source[field.name] : partial ? existing[field.name] : undefined
    const value = normalizeValue(field, raw)
    if (value === undefined) {
      if (field.required && !partial) throw new StoreError(`字段 ${field.name} 必填`)
      if (field.required && partial && hasKey) throw new StoreError(`字段 ${field.name} 必填`)
      if (!partial) continue
      if (hasKey) delete next[field.name]
      continue
    }
    if (field.type === 'date' && !DATE_RE.test(String(value))) {
      throw new StoreError(`字段 ${field.name} 必须是 YYYY-MM-DD`)
    }
    if (field.type === 'enum' && !field.options?.includes(String(value))) {
      throw new StoreError(`字段 ${field.name} 只能是: ${field.options?.join(', ')}`)
    }
    next[field.name] = value
  }

  if (!partial) {
    for (const field of schema.fields) {
      if (field.required && isEmpty(next[field.name])) {
        throw new StoreError(`字段 ${field.name} 必填`)
      }
    }
  }

  return next
}

function toCollection(row: CollectionRow): CollectionPublic {
  return {
    id: row.id,
    name: row.name,
    title: row.title,
    schema: parseSchema(row.schema_json),
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

function toRecord(row: RecordRow, collectionName: string): RecordPublic {
  return {
    id: row.id,
    collection: collectionName,
    data: parseData(row.data_json),
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

async function getCollectionRow(db: D1Database, projectId: number, name: string) {
  const row = await db
    .prepare(
      `SELECT id, project_id, name, title, schema_json, created_at, updated_at
       FROM collections WHERE project_id = ? AND name = ?`,
    )
    .bind(projectId, name)
    .first<CollectionRow>()
  if (!row) throw new StoreError('集合不存在', 404)
  return row
}

export async function listCollections(db: D1Database, projectId: number): Promise<CollectionPublic[]> {
  const rows = await db
    .prepare(
      `SELECT id, project_id, name, title, schema_json, created_at, updated_at
       FROM collections WHERE project_id = ? ORDER BY id ASC`,
    )
    .bind(projectId)
    .all<CollectionRow>()
  return (rows.results ?? []).map(toCollection)
}

export async function getCollection(db: D1Database, projectId: number, name: string) {
  return toCollection(await getCollectionRow(db, projectId, name))
}

export async function createCollection(
  db: D1Database,
  projectId: number,
  input: { name?: string; title?: string; schema?: unknown; fields?: unknown },
): Promise<CollectionPublic> {
  const name = input.name?.trim() ?? ''
  assertCollectionName(name)
  const title = input.title?.trim() || name
  const schema = parseSchema(input.schema ?? input.fields)
  const exists = await db
    .prepare('SELECT id FROM collections WHERE project_id = ? AND name = ?')
    .bind(projectId, name)
    .first()
  if (exists) throw new StoreError('集合已存在')

  const row = await db
    .prepare(
      `INSERT INTO collections (project_id, name, title, schema_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
       RETURNING id, project_id, name, title, schema_json, created_at, updated_at`,
    )
    .bind(projectId, name, title, JSON.stringify(schema))
    .first<CollectionRow>()
  if (!row) throw new StoreError('创建失败', 500)
  return toCollection(row)
}

export async function updateCollection(
  db: D1Database,
  projectId: number,
  name: string,
  input: { title?: string; schema?: unknown; fields?: unknown },
): Promise<CollectionPublic> {
  const current = await getCollectionRow(db, projectId, name)
  const title = input.title?.trim() || current.title
  const schema = input.schema || input.fields ? parseSchema(input.schema ?? input.fields) : parseSchema(current.schema_json)

  if (input.schema || input.fields) {
    const records = await db
      .prepare('SELECT id, data_json FROM records WHERE project_id = ? AND collection_id = ?')
      .bind(projectId, current.id)
      .all<{ id: number; data_json: string }>()
    for (const record of records.results ?? []) {
      try {
        validateRecordData(schema, parseData(record.data_json))
      } catch (err) {
        const message = err instanceof Error ? err.message : '记录不符合新 schema'
        throw new StoreError(`记录 #${record.id} 不符合新 schema：${message}`)
      }
    }
  }

  await db
    .prepare(
      `UPDATE collections SET title = ?, schema_json = ?, updated_at = datetime('now')
       WHERE id = ? AND project_id = ?`,
    )
    .bind(title, JSON.stringify(schema), current.id, projectId)
    .run()
  return getCollection(db, projectId, name)
}

export async function deleteCollection(db: D1Database, projectId: number, name: string) {
  const current = await getCollectionRow(db, projectId, name)
  await db.prepare('DELETE FROM records WHERE project_id = ? AND collection_id = ?').bind(projectId, current.id).run()
  await db.prepare('DELETE FROM collections WHERE id = ? AND project_id = ?').bind(current.id, projectId).run()
}

function matchFilter(data: Record<string, unknown>, filter?: Record<string, unknown>, q?: string) {
  if (filter) {
    for (const [key, expected] of Object.entries(filter)) {
      if (JSON.stringify(data[key]) !== JSON.stringify(expected)) return false
    }
  }
  if (q?.trim()) {
    const haystack = JSON.stringify(data).toLowerCase()
    if (!haystack.includes(q.trim().toLowerCase())) return false
  }
  return true
}

export async function listRecords(
  db: D1Database,
  projectId: number,
  collectionName: string,
  options?: { filter?: unknown; q?: string },
): Promise<RecordPublic[]> {
  const collection = await getCollectionRow(db, projectId, collectionName)
  const rows = await db
    .prepare(
      `SELECT id, project_id, collection_id, data_json, created_at, updated_at
       FROM records WHERE project_id = ? AND collection_id = ?
       ORDER BY id DESC`,
    )
    .bind(projectId, collection.id)
    .all<RecordRow>()

  const filter =
    options?.filter && typeof options.filter === 'object' && !Array.isArray(options.filter)
      ? (options.filter as Record<string, unknown>)
      : undefined

  return (rows.results ?? [])
    .map((row) => toRecord(row, collection.name))
    .filter((record) => matchFilter(record.data, filter, options?.q))
}

export async function getRecord(
  db: D1Database,
  projectId: number,
  collectionName: string,
  id: number,
): Promise<RecordPublic> {
  const collection = await getCollectionRow(db, projectId, collectionName)
  const row = await db
    .prepare(
      `SELECT id, project_id, collection_id, data_json, created_at, updated_at
       FROM records WHERE id = ? AND project_id = ? AND collection_id = ?`,
    )
    .bind(id, projectId, collection.id)
    .first<RecordRow>()
  if (!row) throw new StoreError('记录不存在', 404)
  return toRecord(row, collection.name)
}

export async function createRecord(
  db: D1Database,
  projectId: number,
  collectionName: string,
  data: unknown,
): Promise<RecordPublic> {
  const collection = await getCollectionRow(db, projectId, collectionName)
  const schema = parseSchema(collection.schema_json)
  const valid = validateRecordData(schema, data)
  const row = await db
    .prepare(
      `INSERT INTO records (project_id, collection_id, data_json, created_at, updated_at)
       VALUES (?, ?, ?, datetime('now'), datetime('now'))
       RETURNING id, project_id, collection_id, data_json, created_at, updated_at`,
    )
    .bind(projectId, collection.id, JSON.stringify(valid))
    .first<RecordRow>()
  if (!row) throw new StoreError('创建失败', 500)
  return toRecord(row, collection.name)
}

export async function updateRecord(
  db: D1Database,
  projectId: number,
  collectionName: string,
  id: number,
  data: unknown,
): Promise<RecordPublic> {
  const collection = await getCollectionRow(db, projectId, collectionName)
  const current = await getRecord(db, projectId, collectionName, id)
  const schema = parseSchema(collection.schema_json)
  const valid = validateRecordData(schema, data, true, current.data)
  await db
    .prepare(
      `UPDATE records SET data_json = ?, updated_at = datetime('now')
       WHERE id = ? AND project_id = ? AND collection_id = ?`,
    )
    .bind(JSON.stringify(valid), id, projectId, collection.id)
    .run()
  return getRecord(db, projectId, collectionName, id)
}

export async function deleteRecord(
  db: D1Database,
  projectId: number,
  collectionName: string,
  id: number,
) {
  const collection = await getCollectionRow(db, projectId, collectionName)
  const existing = await db
    .prepare('SELECT id FROM records WHERE id = ? AND project_id = ? AND collection_id = ?')
    .bind(id, projectId, collection.id)
    .first()
  if (!existing) throw new StoreError('记录不存在', 404)
  await db
    .prepare('DELETE FROM records WHERE id = ? AND project_id = ? AND collection_id = ?')
    .bind(id, projectId, collection.id)
    .run()
}
