import { AppError } from './errors'
import type { TableSchema } from './types'

const SLUG_RE = /^[a-z][a-z0-9_-]{0,119}$/
const FIELD_RE = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/
const ALLOWED_TYPES = new Set(['string', 'number', 'boolean', 'date', 'json', 'array'])

export function assertSlug(slug: string, label = 'slug') {
  if (!SLUG_RE.test(slug)) {
    throw new AppError('VALIDATION_ERROR', `${label} must start with a lowercase letter and contain only a-z, 0-9, _ or -`)
  }
}

export function parseSchema(input: unknown): TableSchema {
  if (input == null || input === '') return {}
  const raw = typeof input === 'string' ? JSON.parse(input) : input
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AppError('VALIDATION_ERROR', 'schema must be an object')
  }
  const schema: TableSchema = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!FIELD_RE.test(key)) throw new AppError('VALIDATION_ERROR', `Invalid field name: ${key}`)
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new AppError('VALIDATION_ERROR', `Invalid schema for field ${key}`)
    }
    const rule = value as Record<string, unknown>
    const type = rule.type == null ? 'json' : String(rule.type)
    if (!ALLOWED_TYPES.has(type)) {
      throw new AppError('VALIDATION_ERROR', `Unsupported type for field ${key}`)
    }
    schema[key] = {
      type,
      required: Boolean(rule.required),
      ...(typeof rule.description === 'string' ? { description: rule.description } : {}),
    }
  }
  return schema
}

export function parseJsonObject(raw: string): Record<string, unknown> {
  try {
    const value = JSON.parse(raw) as unknown
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    return value as Record<string, unknown>
  } catch {
    return {}
  }
}

function matchesType(type: string, value: unknown): boolean {
  if (type === 'string' || type === 'date') return typeof value === 'string'
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value)
  if (type === 'boolean') return typeof value === 'boolean'
  if (type === 'array') return Array.isArray(value)
  return true
}

export function validateRecordData(
  schema: TableSchema,
  input: unknown,
  mode: 'create' | 'replace' | 'patch',
  existing: Record<string, unknown> = {},
): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new AppError('VALIDATION_ERROR', 'data must be an object')
  }
  const source = input as Record<string, unknown>
  const next = mode === 'patch' ? { ...existing } : {}
  const keys = Object.keys(schema)

  if (mode !== 'patch') {
    for (const key of Object.keys(source)) {
      if (keys.length > 0 && !schema[key]) {
        throw new AppError('VALIDATION_ERROR', `Unknown field: ${key}`)
      }
    }
  } else {
    for (const key of Object.keys(source)) {
      if (keys.length > 0 && !schema[key]) {
        throw new AppError('VALIDATION_ERROR', `Unknown field: ${key}`)
      }
    }
  }

  const fields = keys.length > 0 ? keys : Object.keys({ ...existing, ...source })
  for (const key of fields) {
    const rule = schema[key]
    const hasKey = Object.prototype.hasOwnProperty.call(source, key)
    const value = hasKey ? source[key] : mode === 'patch' ? existing[key] : undefined
    if (value === undefined || value === null) {
      if (rule?.required && mode !== 'patch') {
        throw new AppError('VALIDATION_ERROR', `Field ${key} is required`)
      }
      if (rule?.required && mode === 'patch' && hasKey) {
        throw new AppError('VALIDATION_ERROR', `Field ${key} is required`)
      }
      if (mode === 'patch' && hasKey) delete next[key]
      continue
    }
    if (rule?.type && !matchesType(rule.type, value)) {
      throw new AppError('VALIDATION_ERROR', `Field ${key} must be ${rule.type}`)
    }
    if (rule?.type === 'date' && typeof value === 'string' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new AppError('VALIDATION_ERROR', `Field ${key} must be YYYY-MM-DD`)
    }
    next[key] = value
  }

  if (mode !== 'patch') {
    for (const [key, rule] of Object.entries(schema)) {
      if (rule.required && (next[key] === undefined || next[key] === null)) {
        throw new AppError('VALIDATION_ERROR', `Field ${key} is required`)
      }
    }
  }

  return next
}

export function assertFieldName(name: string) {
  if (!FIELD_RE.test(name)) {
    throw new AppError('VALIDATION_ERROR', `Invalid filter field: ${name}`)
  }
}
