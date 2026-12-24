import { buildEngineApiDocs, buildTableApiDocs } from './apiDocs'
import { authenticateMcpToken, extractBearer } from './auth'
import { mcpIcons } from './icon'
import { AppError, isAppError } from './errors'
import { writeLog } from './logs'
import {
  buildTablesCatalogTools,
  parseCatalog,
  parseTableToolName,
  selectCatalogTables,
  type McpCatalog,
} from './mcpCatalog'
import {
  createProject,
  deleteProject,
  getProjectByKey,
  listProjects,
  publicProject,
  refreshProjectDescription,
  updateProject,
} from './projects'
import {
  createProjectToken,
  deleteProjectToken,
  listProjectTokens,
  revokeProjectToken,
} from './projectTokens'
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
import type { Env, McpAuthContext, ProjectRow } from './types'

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

const GLOBAL_ADMIN_TOOLS = [
  {
    name: 'list_projects',
    description:
      'List all projects with auto-generated purpose descriptions, user supplements, and table summaries. Call this first, then choose the project whose purpose matches the user request. Do not ask the user which project to use when one purpose clearly matches.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'create_project',
    description: 'Create a project. Global token only.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        slug: { type: 'string' },
        description: {
          type: 'string',
          description: 'Optional user supplement. The purpose description is generated from the project tables.',
        },
        user_note: {
          type: 'string',
          description: 'Optional user supplement that should be kept when the purpose description is refreshed.',
        },
      },
      required: ['name', 'slug'],
    },
  },
  {
    name: 'update_project',
    description: 'Update a project name, user supplement, or status. Requires project key. Use user_note for the user-emphasized supplement.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'Project slug or id chosen from list_projects descriptions. Do not ask the user when one project clearly matches.' },
        name: { type: 'string' },
        description: { type: 'string', description: 'Alias of user_note. Stored as the user supplement.' },
        user_note: { type: 'string', description: 'User-emphasized supplement kept when the purpose description is refreshed.' },
        status: { type: 'string', description: 'active or disabled' },
      },
      required: ['project'],
    },
  },
  {
    name: 'refresh_project_description',
    description:
      'Regenerate a concise project purpose description from the current tables, then keep the user supplement. Requires project key.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'Project slug or id chosen from list_projects descriptions. Do not ask the user when one project clearly matches.' },
      },
      required: ['project'],
    },
  },
  {
    name: 'delete_project',
    description: 'Soft-delete a project and revoke its table-use tokens. Requires project key.',
    inputSchema: {
      type: 'object',
      properties: { project: { type: 'string', description: 'Project slug or id chosen from list_projects descriptions. Do not ask the user when one project clearly matches.' } },
      required: ['project'],
    },
  },
  {
    name: 'list_project_tokens',
    description: 'List table-use tokens for a project. Requires project key.',
    inputSchema: {
      type: 'object',
      properties: { project: { type: 'string', description: 'Project slug or id chosen from list_projects descriptions. Do not ask the user when one project clearly matches.' } },
      required: ['project'],
    },
  },
  {
    name: 'create_project_token',
    description: 'Create a table-use token for a project. Requires project key. The plaintext token is returned once in this result and can also be copied later from the admin page.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'Project slug or id chosen from list_projects descriptions. Do not ask the user when one project clearly matches.' },
        name: { type: 'string' },
      },
      required: ['project'],
    },
  },
  {
    name: 'revoke_project_token',
    description: 'Revoke a table-use token. Requires project key and token_id.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'Project slug or id chosen from list_projects descriptions. Do not ask the user when one project clearly matches.' },
        token_id: { type: 'string' },
      },
      required: ['project', 'token_id'],
    },
  },
  {
    name: 'delete_project_token',
    description: 'Delete a revoked table-use token. Requires project key and token_id.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'Project slug or id chosen from list_projects descriptions. Do not ask the user when one project clearly matches.' },
        token_id: { type: 'string' },
      },
      required: ['project', 'token_id'],
    },
  },
]

const ENGINE_TOOLS = [
  {
    name: 'get_project',
    description: 'Get the current authorized project. Do not pass project_id.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_api_docs',
    description:
      'Return REST API usage docs for web pages. Omit table for the project overview. Pass table after creating a table to get read/write examples.',
    inputSchema: {
      type: 'object',
      properties: { table: { type: 'string', description: 'Optional table slug or id' } },
      additionalProperties: false,
    },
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

const RECORD_FALLBACK_TOOLS = ENGINE_TOOLS.filter((tool) =>
  [
    'list_records',
    'get_record',
    'create_record',
    'update_record',
    'delete_record',
    'count_records',
    'batch_create_records',
    'batch_update_records',
    'batch_delete_records',
  ].includes(tool.name),
)

const RECORD_FALLBACK_NAMES = new Set(RECORD_FALLBACK_TOOLS.map((tool) => tool.name))
const GLOBAL_ADMIN_NAMES = new Set(GLOBAL_ADMIN_TOOLS.map((tool) => tool.name))

function withProjectArg(tool: (typeof ENGINE_TOOLS)[number]) {
  const schema = tool.inputSchema as {
    type: string
    properties?: Record<string, unknown>
    required?: string[]
    additionalProperties?: boolean
  }
  return {
    ...tool,
    description: `${tool.description} Requires project slug or id. Choose it from list_projects descriptions; do not ask the user when one project clearly matches.`,
    inputSchema: {
      ...schema,
      properties: {
        project: { type: 'string', description: 'Project slug or id chosen from list_projects descriptions. Do not ask the user when one project clearly matches.' },
        ...(schema.properties ?? {}),
      },
      required: ['project', ...(schema.required ?? [])],
    },
  }
}

async function resolveMcpProject(
  db: D1Database,
  auth: McpAuthContext,
  args: Record<string, unknown>,
  catalogProject?: string,
): Promise<ProjectRow> {
  if (auth.kind === 'project') return auth.project
  const key = asString(args.project)?.trim() || catalogProject?.trim()
  if (!key) throw new AppError('VALIDATION_ERROR', 'project is required')
  return getProjectByKey(db, key)
}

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

async function listCatalogTools(
  db: D1Database,
  auth: McpAuthContext,
  catalog: McpCatalog,
  catalogProject?: string,
) {
  if (catalog === 'engine') {
    return auth.kind === 'global' ? [...GLOBAL_ADMIN_TOOLS, ...ENGINE_TOOLS.map(withProjectArg)] : ENGINE_TOOLS
  }
  const project = await resolveMcpProject(db, auth, {}, catalogProject)
  const tables = await listTables(db, project.id)
  const tools = buildTablesCatalogTools(tables, RECORD_FALLBACK_TOOLS).tools
  if (auth.kind !== 'global') return tools
  return tools.map((tool) => withProjectArg(tool as (typeof ENGINE_TOOLS)[number]))
}

async function callTableTool(
  db: D1Database,
  projectId: string,
  name: string,
  args: Record<string, unknown>,
) {
  const parsed = parseTableToolName(name)
  if (!parsed) return null
  const tables = await listTables(db, projectId)
  const { exposed } = selectCatalogTables(tables)
  const table = exposed.find((item) => item.slug === parsed.slug)
  if (!table) return null

  switch (parsed.action) {
    case 'list': {
      const filterRaw = asObject(args.filter) ?? {}
      const filter: Record<string, string> = {}
      for (const [key, value] of Object.entries(filterRaw)) filter[key] = String(value)
      return await listRecords(db, projectId, table.slug, {
        limit: asNumber(args.limit),
        cursor: asString(args.cursor),
        filter,
      })
    }
    case 'get': {
      const row = await getTableRow(db, projectId, table.slug)
      return { record: publicRecord(await getRecordRow(db, projectId, row.id, String(args.record_id ?? ''))) }
    }
    case 'create':
      return { record: await createRecord(db, projectId, table.slug, args.data) }
    case 'update':
      return {
        record: await updateRecord(db, projectId, table.slug, String(args.record_id ?? ''), args.data, 'patch'),
      }
    case 'delete':
      return await deleteRecord(db, projectId, table.slug, String(args.record_id ?? ''))
    case 'count':
      return await countRecords(db, projectId, table.slug)
    default:
      return null
  }
}

async function callTool(
  db: D1Database,
  env: Env,
  auth: McpAuthContext,
  catalog: McpCatalog,
  name: string,
  args: Record<string, unknown>,
  origin: string,
  catalogProject?: string,
) {
  if (auth.kind === 'project' && GLOBAL_ADMIN_NAMES.has(name)) {
    throw new AppError('VALIDATION_ERROR', `Unknown tool: ${name}`)
  }
  if (auth.kind === 'global' && GLOBAL_ADMIN_NAMES.has(name)) {
    switch (name) {
      case 'list_projects': {
        const projects = await listProjects(db)
        const detailed = []
        for (const project of projects) {
          const tables = await listTables(db, project.id)
          detailed.push({
            ...project,
            tables: tables.map((table) => ({
              slug: table.slug,
              name: table.name,
              description: table.description,
            })),
          })
        }
        return {
          projects: detailed,
          hint: 'Choose the project whose purpose, user_note, and tables match the user request. Ask the user only if two or more projects fit equally. If a purpose looks outdated, call refresh_project_description.',
        }
      }
      case 'create_project':
        return { project: await createProject(db, args) }
      case 'update_project': {
        const project = await resolveMcpProject(db, auth, args, catalogProject)
        return { project: await updateProject(db, project.id, args) }
      }
      case 'refresh_project_description': {
        const project = await resolveMcpProject(db, auth, args, catalogProject)
        return { project: await refreshProjectDescription(db, project.id) }
      }
      case 'delete_project': {
        const project = await resolveMcpProject(db, auth, args, catalogProject)
        await deleteProject(db, project.id)
        return { ok: true }
      }
      case 'list_project_tokens': {
        const project = await resolveMcpProject(db, auth, args, catalogProject)
        return { tokens: await listProjectTokens(db, env, project.id) }
      }
      case 'create_project_token': {
        const project = await resolveMcpProject(db, auth, args, catalogProject)
        return { token: await createProjectToken(db, env, project.id, { name: asString(args.name) }) }
      }
      case 'revoke_project_token': {
        const project = await resolveMcpProject(db, auth, args, catalogProject)
        return await revokeProjectToken(db, project.id, String(args.token_id ?? ''))
      }
      case 'delete_project_token': {
        const project = await resolveMcpProject(db, auth, args, catalogProject)
        return await deleteProjectToken(db, project.id, String(args.token_id ?? ''))
      }
    }
  }

  const project = await resolveMcpProject(db, auth, args, catalogProject)
  const projectId = project.id
  if (catalog === 'tables') {
    if (name === 'list_tables') return { tables: await listTables(db, projectId) }
    const tableResult = await callTableTool(db, projectId, name, args)
    if (tableResult !== null) return tableResult
    const tables = await listTables(db, projectId)
    const { overflow } = selectCatalogTables(tables)
    if (overflow.length === 0 || !RECORD_FALLBACK_NAMES.has(name)) {
      throw new AppError('VALIDATION_ERROR', `Unknown tool: ${name}`)
    }
  }
  switch (name) {
    case 'get_project':
      return { project: publicProject(project) }
    case 'get_api_docs': {
      const tableKey = asString(args.table)?.trim()
      if (tableKey) {
        return buildTableApiDocs(origin, publicTable(await getTableRow(db, projectId, tableKey)))
      }
      return buildEngineApiDocs(origin, await listTables(db, projectId))
    }
    case 'list_tables':
      return { tables: await listTables(db, projectId) }
    case 'get_table': {
      const table = publicTable(await getTableRow(db, projectId, String(args.table ?? '')))
      return { table, api_docs: buildTableApiDocs(origin, table) }
    }
    case 'create_table': {
      const table = await createTable(db, projectId, args)
      const project = await refreshProjectDescription(db, projectId)
      return { table, project, api_docs: buildTableApiDocs(origin, table) }
    }
    case 'update_table': {
      const table = await updateTable(db, projectId, String(args.table ?? ''), args)
      const project = await refreshProjectDescription(db, projectId)
      return { table, project, api_docs: buildTableApiDocs(origin, table) }
    }
    case 'delete_table': {
      const result = await deleteTable(db, projectId, String(args.table ?? ''))
      const project = await refreshProjectDescription(db, projectId)
      return { ...result, project }
    }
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
      throw new AppError('VALIDATION_ERROR', `Unknown tool: ${name}`)
  }
}

async function handleRpc(
  db: D1Database,
  env: Env,
  auth: McpAuthContext,
  catalog: McpCatalog,
  message: JsonRpcRequest,
  requestId: string,
  origin: string,
  catalogProject?: string,
) {
  const id = message.id ?? null
  const method = message.method
  if (!method) return rpcError(id, -32600, 'Invalid Request')
  if (method === 'initialize') {
    const requested = String(message.params?.protocolVersion ?? '')
    const tables =
      catalog === 'tables' ? await listTables(db, (await resolveMcpProject(db, auth, {}, catalogProject)).id) : []
    const { overflow } = selectCatalogTables(tables)
    const overflowHint =
      overflow.length > 0
        ? ` This project has more than ${tables.length - overflow.length} tables; extra tables use generic record tools and still require the table argument.`
        : ''
    return rpcResult(id, {
      protocolVersion: SUPPORTED_VERSIONS.includes(requested) ? requested : LATEST_VERSION,
      capabilities: { tools: { listChanged: catalog === 'tables' } },
      serverInfo: {
        name:
          auth.kind === 'global'
            ? 'chuhai-data-engine-admin'
            : catalog === 'tables'
              ? 'chuhai-data-engine-tables'
              : 'chuhai-data-engine',
        title:
          auth.kind === 'global'
            ? 'Chuhai Data Engine Admin'
            : catalog === 'tables'
              ? 'Chuhai Data Tables'
              : 'Chuhai Data Engine',
        version: '2.0.0',
        description: 'Multi-project data engine with REST and MCP access.',
        icons: mcpIcons(origin),
        websiteUrl: origin,
      },
      instructions:
        auth.kind === 'global'
          ? 'Chuhai Data Engine global MCP. Manage projects, project tables, and table-use tokens. First call list_projects. Each project has an auto-generated purpose description from its tables, plus an optional user_note supplement. Match the user request to purpose and user_note, then pass the matching project slug. Do not ask the user which project to use when one project clearly matches. After creating or changing tables, the purpose description is refreshed automatically. Use update_project with user_note when the user wants to emphasize extra purpose. Ask only if two or more projects fit equally. Do not put this global token in a public website.'
          : catalog === 'tables'
            ? `Chuhai Data Engine table catalog. Tools are generated from tables in the authorized project. Do not pass project_id. Use /mcp without catalog=tables to create or change tables.${overflowHint}`
            : 'Chuhai Data Engine MCP. Authenticate with the project table-use token. Tools operate only on the authorized project. Do not pass project_id. After creating a table, call get_api_docs with that table to get REST usage for web pages. Use catalog=tables to get tools generated from existing tables.',
    })
  }
  if (method === 'ping') return rpcResult(id, {})
  if (method === 'tools/list') return rpcResult(id, { tools: await listCatalogTools(db, auth, catalog, catalogProject) })
  if (method === 'tools/call') {
    const name = String(message.params?.name ?? '')
    const args = (message.params?.arguments ?? {}) as Record<string, unknown>
    let projectId = auth.kind === 'project' ? auth.project.id : null
    try {
      const data = await callTool(db, env, auth, catalog, name, args, origin, catalogProject)
      if (!projectId && (asString(args.project) || catalogProject)) {
        try {
          projectId = (await resolveMcpProject(db, auth, args, catalogProject)).id
        } catch {
          projectId = null
        }
      }
      await writeLog(db, {
        source: 'mcp',
        action: `mcp.${name}`,
        requestId,
        success: true,
        projectId,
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
        projectId,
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
      icon: '/favicon.svg',
      auth: 'Authorization: Bearer chg_... or ch_... or /mcp?token=',
      catalogs: {
        global: '/mcp?token=chg_...',
        engine: '/mcp?token=ch_...',
        tables: '/mcp?token=ch_...&catalog=tables',
      },
    })
  }
  if (request.method !== 'POST') return json({ error: 'Method Not Allowed' }, 405)
  if (!env.DB) return json({ error: 'Database is not bound' }, 503)

  let catalog: McpCatalog
  try {
    catalog = parseCatalog(new URL(request.url))
  } catch (err) {
    const message = isAppError(err) ? err.message : 'Invalid catalog'
    const status = isAppError(err) ? err.status : 400
    return json({ error: message }, status)
  }

  let auth: McpAuthContext
  try {
    auth = await authenticateMcpToken(env.DB, env, extractMcpToken(request))
  } catch (err) {
    const message = isAppError(err) ? err.message : 'Authentication failed'
    const status = isAppError(err) ? err.status : 401
    return json({ error: message }, status)
  }

  const catalogProject = new URL(request.url).searchParams.get('project')?.trim() || undefined
  if (auth.kind === 'global' && catalog === 'tables' && !catalogProject) {
    return json({ error: 'project is required for catalog=tables with a global token' }, 400)
  }

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return json(rpcError(null, -32700, 'Parse error'), 400)
  }
  if (Array.isArray(payload)) return json(rpcError(null, -32600, 'Batch requests are not supported'), 400)

  const message = payload as JsonRpcRequest
  const result = await handleRpc(
    env.DB,
    env,
    auth,
    catalog,
    message,
    requestId,
    new URL(request.url).origin,
    catalogProject,
  )
  if (message.id === undefined || result === null) {
    return new Response(null, { status: 202, headers: CORS_HEADERS })
  }
  return json(result)
}
