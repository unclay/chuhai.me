import { AppError } from './errors'
import { MAX_PROJECT_TABLES } from './tables'
import type { TableSchema } from './types'

export type McpCatalog = 'engine' | 'tables'

export const MAX_CATALOG_TABLES = MAX_PROJECT_TABLES
export const TABLE_TOOL_ACTIONS = ['list', 'get', 'create', 'update', 'delete', 'count'] as const
export type TableToolAction = (typeof TABLE_TOOL_ACTIONS)[number]

const ACTION_SET = new Set<string>(TABLE_TOOL_ACTIONS)

export type CatalogTable = {
  name: string
  slug: string
  description: string
  schema: TableSchema | Record<string, unknown>
}

export function parseCatalog(url: URL): McpCatalog {
  const raw = url.searchParams.get('catalog')?.trim().toLowerCase()
  if (!raw || raw === 'engine') return 'engine'
  if (raw === 'tables') return 'tables'
  throw new AppError('VALIDATION_ERROR', 'catalog must be engine or tables', 400)
}

export function tableToolName(slug: string, action: TableToolAction) {
  return `${slug}_${action}`
}

export function parseTableToolName(name: string): { slug: string; action: TableToolAction } | null {
  const match = name.match(/^(.*)_([a-z]+)$/)
  if (!match) return null
  const slug = match[1]
  const action = match[2]
  if (!slug || !ACTION_SET.has(action)) return null
  return { slug, action: action as TableToolAction }
}

function fieldJsonType(type: string | undefined) {
  if (type === 'number') return { type: 'number' }
  if (type === 'boolean') return { type: 'boolean' }
  if (type === 'array') return { type: 'array' }
  if (type === 'json') return { type: 'object' }
  if (type === 'date') return { type: 'string', description: 'YYYY-MM-DD' }
  return { type: 'string' }
}

export function recordDataSchema(schema: CatalogTable['schema'], mode: 'create' | 'patch') {
  const entries = Object.entries(schema ?? {})
  if (entries.length === 0) {
    return { type: 'object', additionalProperties: true }
  }
  const properties: Record<string, unknown> = {}
  const required: string[] = []
  for (const [key, raw] of entries) {
    const rule = raw && typeof raw === 'object' ? (raw as { type?: string; required?: boolean; description?: string }) : {}
    properties[key] = {
      ...fieldJsonType(rule.type),
      ...(rule.description ? { description: rule.description } : {}),
    }
    if (mode === 'create' && rule.required) required.push(key)
  }
  return {
    type: 'object',
    properties,
    additionalProperties: false,
    ...(required.length > 0 ? { required } : {}),
  }
}

function tableTitle(table: CatalogTable) {
  return table.name || table.slug
}

export function buildTableTools(table: CatalogTable) {
  const title = tableTitle(table)
  const hint = table.description ? ` ${table.description}` : ''
  return [
    {
      name: tableToolName(table.slug, 'list'),
      description: `List records in table ${title} (${table.slug}).${hint}`,
      inputSchema: {
        type: 'object',
        properties: {
          limit: { type: 'number' },
          cursor: { type: 'string' },
          filter: { type: 'object' },
        },
        additionalProperties: false,
      },
    },
    {
      name: tableToolName(table.slug, 'get'),
      description: `Get one record from table ${title} (${table.slug}) by id.`,
      inputSchema: {
        type: 'object',
        properties: { record_id: { type: 'string' } },
        required: ['record_id'],
        additionalProperties: false,
      },
    },
    {
      name: tableToolName(table.slug, 'create'),
      description: `Create a record in table ${title} (${table.slug}).`,
      inputSchema: {
        type: 'object',
        properties: { data: recordDataSchema(table.schema, 'create') },
        required: ['data'],
        additionalProperties: false,
      },
    },
    {
      name: tableToolName(table.slug, 'update'),
      description: `Patch a record in table ${title} (${table.slug}). Only provided fields are changed.`,
      inputSchema: {
        type: 'object',
        properties: {
          record_id: { type: 'string' },
          data: recordDataSchema(table.schema, 'patch'),
        },
        required: ['record_id', 'data'],
        additionalProperties: false,
      },
    },
    {
      name: tableToolName(table.slug, 'delete'),
      description: `Soft-delete one record in table ${title} (${table.slug}). This cannot be undone from the API.`,
      inputSchema: {
        type: 'object',
        properties: { record_id: { type: 'string' } },
        required: ['record_id'],
        additionalProperties: false,
      },
    },
    {
      name: tableToolName(table.slug, 'count'),
      description: `Count records in table ${title} (${table.slug}).`,
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    },
  ]
}

export const LIST_TABLES_TOOL = {
  name: 'list_tables',
  description: 'List data tables in the current project. Use this to discover table slugs.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
}

export function selectCatalogTables(tables: CatalogTable[]) {
  return {
    exposed: tables.slice(0, MAX_CATALOG_TABLES),
    overflow: tables.slice(MAX_CATALOG_TABLES),
  }
}

export function buildTablesCatalogTools(tables: CatalogTable[], fallbackTools: unknown[]) {
  const { exposed, overflow } = selectCatalogTables(tables)
  const tools: unknown[] = [LIST_TABLES_TOOL, ...exposed.flatMap((table) => buildTableTools(table))]
  if (overflow.length > 0) tools.push(...fallbackTools)
  return { tools, exposed, overflow }
}
