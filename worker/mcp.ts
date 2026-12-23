import { authenticateProjectToken, extractBearer } from './auth'
import { isAppError } from './errors'
import { writeLog } from './logs'
import { publicProject } from './projects'
import {
  batchCreateRecords,
  batchDeleteRecords,
  batchUpdateRecords,
  countRecords,
  createRecord,
  deleteRecord,
  getRecordRow,
  listRecords,
  publicRecord,
  updateRecord,
} from './records'
import { createTable, deleteTable, getTableRow, listTables, publicTable, updateTable } from './tables'
import type { AuthContext, Env } from './types'

const SUPPORTED_VERSIONS = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25']
const LATEST_VERSION = '2025-06-18'

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, Accept, MCP-Protocol-Version, Mcp-Session-Id, X-API-Token',
}

type JsonRpcId = string | number | null
type JsonRpcRequest = {
  jsonrpc?: string
  id?: JsonRpcId
  method?: string
  params?: Record<string, unknown>
}

const TOOLS = [
  {
    name: 'get_project',
    description: 'Get the current authorized project. Do not pass project_id.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'list_tables',
    description: 'List data tables in the current project.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_table',
    description: 'Get one data table by slug or id.',
    inputSchema: {
      type: 'object',
      properties: { table: { type: 'string' } },
      required: ['table'],
    },
  },
  {
    name: 'create_table',
    description: 'Create a dynamic data table in the current project.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        slug: { type: 'string' },
        description: { type: 'string' },
        schema: { type: 'object' },
      },
      required: ['name'],
    },
  },
  {
    name: 'update_table',
    description: 'Update a table name, description, or schema.',
    inputSchema: {
      type: 'object',
      properties: {
        table: { type: 'string' },
        name: { type: 'string' },
        description: { type: 'string' },
        schema: { type: 'object' },
      },
      required: ['table'],
    },
  },
  {
    name: 'delete_table',
    description: 'Soft-delete a table in the current project. Records become inaccessible.',
    inputSchema: {
      type: 'object',
      properties: { table: { type: 'string' } },
      required: ['table'],
    },
  },
  {
    name: 'list_records',
    description: 'List records in a table with optional filter and cursor pagination.',
    inputSchema: {
      type: 'object',
      properties: {
        table: { type: 'string' },
        limit: { type: 'number' },
        cursor: { type: 'string' },
        filter: { type: 'object' },
      },
      required: ['table'],
    },
  },
  {
    name: 'get_record',
    description: 'Get one record by id.',
    inputSchema: {
      type: 'object',
      properties: { table: { type: 'string' }, record_id: { type: 'string' } },
      required: ['table', 'record_id'],
    },
  },
  {
    name: 'create_record',
    description: 'Create a record in a table.',
    inputSchema: {
      type: 'object',
      properties: { table: { type: 'string' }, data: { type: 'object' } },
      required: ['table', 'data'],
    },
  },
  {
    name: 'update_record',
    description: 'Patch a record. Only provided fields are changed.',
    inputSchema: {
      type: 'object',
      properties: {
        table: { type: 'string' },
        record_id: { type: 'string' },
        data: { type: 'object' },
      },
      required: ['table', 'record_id', 'data'],
    },
  },
  {
    name: 'delete_record',
    description: 'Soft-delete one record in the current project.',
    inputSchema: {
      type: 'object',
      properties: { table: { type: 'string' }, record_id: { type: 'string' } },
      required: ['table', 'record_id'],
    },
  },
  {
    name: 'count_records',
    description: 'Count records in a table.',
    inputSchema: {
      type: 'object',
      properties: { table: { type: 'string' } },
      required: ['table'],
    },
  },
  {
    name: 'batch_create_records',
    description: 'Create up to 100 records in one call.',
    inputSchema: {
      type: 'object',
      properties: { table: { type: 'string' }, records: { type: 'array' } },
      required: ['table', 'records'],
    },
  },
  {
    name: 'batch_update_records',
    description: 'Patch up to 100 records in one call.',
    inputSchema: {
      type: 'object',
      properties: { table: { type: 'string' }, records: { type: 'array' } },
      required: ['table', 'records'],
    },
  },
  {
    name: 'batch_delete_records',
    description: 'Soft-delete up to 100 records. This cannot be undone from the API.',
    inputSchema: {
      type: 'object',
      properties: { table: { type: 'string' }, ids: { type: 'array', items: { type: 'string' } } },
      required: ['table', 'ids'],
    },
  },
]

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  })
}

function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: '2.0', id, result }
}

function rpcError(id: JsonRpcId, code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

function toolText(data: unknown, isError = false) {
  return {
    content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }],
    structuredContent: typeof data === 'string' ? { message: data } : data,
    isError,
  }
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>
  return undefined
}

function extractMcpToken(request: Request): string | undefined {
  const header = extractBearer(request.headers.get('Authorization') ?? undefined)
  if (header) return header
  const url = new URL(request.url)
  const query = url.searchParams.get('token')?.trim()
  if (query) return query
  const path = url.pathname.match(/^\/mcp\/([^/]+)\/?$/)?.[1]
  return path ? decodeURIComponent(path) : undefined
}

async function callTool(db: D1Database, auth: AuthContext, name: string, args: Record<string, unknown>) {
  const projectId = auth.project.id
  switch (name) {
    case 'get_project':
      return { project: publicProject(auth.project) }
    case 'list_tables':
      return { tables: await listTables(db, projectId) }
    case 'get_table':
      return { table: publicTable(await getTableRow(db, projectId, String(args.table ?? ''))) }
    case 'create_table':
      return { table: await createTable(db, projectId, args) }
    case 'update_table':
      return { table: await updateTable(db, projectId, String(args.table ?? ''), args) }
    case 'delete_table':
      return await deleteTable(db, projectId, String(args.table ?? ''))
    case 'list_records': {
      const filterRaw = asObject(args.filter) ?? {}
      const filter: Record<string, string> = {}
      for (const [key, value] of Object.entries(filterRaw)) filter[key] = String(value)
      return await listRecords(db, projectId, String(args.table ?? ''), {
        limit: asNumber(args.limit),
        cursor: asString(args.cursor),
        filter,
      })
    }
    case 'get_record': {
      const table = await getTableRow(db, projectId, String(args.table ?? ''))
      return { record: publicRecord(await getRecordRow(db, projectId, table.id, String(args.record_id ?? ''))) }
    }
    case 'create_record':
      return { record: await createRecord(db, projectId, String(args.table ?? ''), args.data) }
    case 'update_record':
      return {
        record: await updateRecord(
          db,
          projectId,
          String(args.table ?? ''),
          String(args.record_id ?? ''),
          args.data,
          'patch',
        ),
      }
    case 'delete_record':
      return await deleteRecord(db, projectId, String(args.table ?? ''), String(args.record_id ?? ''))
    case 'count_records':
      return await countRecords(db, projectId, String(args.table ?? ''))
    case 'batch_create_records':
      return await batchCreateRecords(db, projectId, String(args.table ?? ''), (args.records as unknown[]) ?? [])
    case 'batch_update_records':
      return await batchUpdateRecords(
        db,
        projectId,
        String(args.table ?? ''),
        (args.records as { id?: string; data?: unknown }[]) ?? [],
      )
    case 'batch_delete_records':
      return await batchDeleteRecords(db, projectId, String(args.table ?? ''), (args.ids as string[]) ?? [])
    default:
      throw new Error(`Unknown tool: ${name}`)
  }
}

async function handleRpc(db: D1Database, auth: AuthContext, message: JsonRpcRequest, requestId: string) {
  const id = message.id ?? null
  const method = message.method
  if (!method) return rpcError(id, -32600, 'Invalid Request')
  if (method === 'initialize') {
    const requested = String(message.params?.protocolVersion ?? '')
    return rpcResult(id, {
      protocolVersion: SUPPORTED_VERSIONS.includes(requested) ? requested : LATEST_VERSION,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'chuhai-data-engine', version: '2.0.0' },
      instructions:
        'Chuhai Data Engine MCP. Authenticate with the project token. Tools operate only on the authorized project. Do not pass project_id.',
    })
  }
  if (method === 'ping') return rpcResult(id, {})
  if (method === 'tools/list') return rpcResult(id, { tools: TOOLS })
  if (method === 'tools/call') {
    const name = String(message.params?.name ?? '')
    const args = (message.params?.arguments ?? {}) as Record<string, unknown>
    try {
      const data = await callTool(db, auth, name, args)
      await writeLog(db, {
        source: 'mcp',
        action: `mcp.${name}`,
        requestId,
        success: true,
        projectId: auth.project.id,
        tokenId: auth.token.id,
      })
      return rpcResult(id, toolText(data))
    } catch (err) {
      const code = isAppError(err) ? err.code : 'INTERNAL_ERROR'
      const text = isAppError(err) ? `${err.code}: ${err.message}` : 'INTERNAL_ERROR'
      await writeLog(db, {
        source: 'mcp',
        action: `mcp.${name}`,
        requestId,
        success: false,
        projectId: auth.project.id,
        tokenId: auth.token.id,
        errorCode: code,
      })
      return rpcResult(id, toolText(text, true))
    }
  }
  if (method.startsWith('notifications/')) return null
  return rpcError(id, -32601, `Method not found: ${method}`)
}

export async function handleMcp(request: Request, env: Env, requestId: string): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS })
  if (request.method === 'GET') {
    return json({
      name: 'chuhai-data-engine',
      transport: 'streamable-http',
      endpoint: '/mcp',
      auth: 'Authorization: Bearer ch... or /mcp?token=',
    })
  }
  if (request.method !== 'POST') return json({ error: 'Method Not Allowed' }, 405)
  if (!env.DB) return json({ error: 'Database is not bound' }, 503)

  let auth: AuthContext
  try {
    auth = await authenticateProjectToken(env.DB, env, extractMcpToken(request))
  } catch (err) {
    const message = isAppError(err) ? err.message : 'Authentication failed'
    const status = isAppError(err) ? err.status : 401
    return json({ error: message }, status)
  }

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return json(rpcError(null, -32700, 'Parse error'), 400)
  }
  if (Array.isArray(payload)) return json(rpcError(null, -32600, 'Batch requests are not supported'), 400)

  const message = payload as JsonRpcRequest
  const result = await handleRpc(env.DB, auth, message, requestId)
  if (message.id === undefined || result === null) {
    return new Response(null, { status: 202, headers: CORS_HEADERS })
  }
  return json(result)
}
