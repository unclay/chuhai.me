import {
  createCategory,
  createLink,
  createNote,
  deleteCategory,
  deleteLink,
  deleteNote,
  getNote,
  listCategories,
  listLinks,
  listNav,
  listNotes,
  listTags,
  updateCategory,
  updateLink,
  updateNote,
  getProjectByToken,
} from './store'
import { extractApiToken, tokenFromMcpPath } from './tokens'
import type { Env, ProjectRow } from './types'
import { StoreError } from './types'

const SUPPORTED_VERSIONS = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25', '2026-07-28']
const LATEST_VERSION = '2025-06-18'

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, Accept, MCP-Protocol-Version, Mcp-Session-Id, Mcp-Method, Mcp-Name, Last-Event-ID, X-API-Token, X-API-Key',
  'Access-Control-Expose-Headers': 'MCP-Protocol-Version, Mcp-Session-Id',
}

type JsonRpcId = string | number | null

type JsonRpcRequest = {
  jsonrpc?: string
  id?: JsonRpcId
  method?: string
  params?: Record<string, unknown>
}

type ToolDef = {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

const TOOLS: ToolDef[] = [
  {
    name: 'get_project',
    description: '查看当前 Token 对应的项目信息。一个 MCP 地址，靠 Token 区分不同平台数据。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_nav',
    description: '获取当前项目的导航数据（分类及其链接）。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'list_categories',
    description: '列出当前项目的全部分类。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'create_category',
    description: '在当前项目新增分类。',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '分类名称' },
        description: { type: 'string', description: '分类描述' },
        sort_order: { type: 'number', description: '排序，越小越靠前' },
      },
      required: ['name'],
    },
  },
  {
    name: 'update_category',
    description: '更新当前项目的分类。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'number', description: '分类 ID' },
        name: { type: 'string' },
        description: { type: 'string' },
        sort_order: { type: 'number' },
      },
      required: ['id', 'name'],
    },
  },
  {
    name: 'delete_category',
    description: '删除分类，同时删除该分类下的链接。',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'number', description: '分类 ID' } },
      required: ['id'],
    },
  },
  {
    name: 'list_links',
    description: '列出当前项目的全部链接。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'create_link',
    description: '在当前项目新增导航链接。',
    inputSchema: {
      type: 'object',
      properties: {
        category_id: { type: 'number', description: '所属分类 ID' },
        name: { type: 'string' },
        description: { type: 'string' },
        url: { type: 'string' },
        icon: { type: 'string', description: 'lucide 图标名，默认 link' },
        sort_order: { type: 'number' },
      },
      required: ['category_id', 'name', 'url'],
    },
  },
  {
    name: 'update_link',
    description: '更新当前项目的导航链接。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'number' },
        category_id: { type: 'number' },
        name: { type: 'string' },
        description: { type: 'string' },
        url: { type: 'string' },
        icon: { type: 'string' },
        sort_order: { type: 'number' },
      },
      required: ['id', 'category_id', 'name', 'url'],
    },
  },
  {
    name: 'delete_link',
    description: '删除当前项目的导航链接。',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'number' } },
      required: ['id'],
    },
  },
  {
    name: 'list_notes',
    description: '列出当前项目的便签，可按标签筛选。',
    inputSchema: {
      type: 'object',
      properties: { tag: { type: 'string', description: '标签名，可选' } },
    },
  },
  {
    name: 'get_note',
    description: '读取当前项目的一条便签。',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'number' } },
      required: ['id'],
    },
  },
  {
    name: 'create_note',
    description: '在当前项目新增便签。',
    inputSchema: {
      type: 'object',
      properties: {
        content: { type: 'string' },
        tags: {
          description: '标签数组，或用逗号/空格分隔的字符串',
          oneOf: [{ type: 'array', items: { type: 'string' } }, { type: 'string' }],
        },
      },
      required: ['content'],
    },
  },
  {
    name: 'update_note',
    description: '更新当前项目的便签。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'number' },
        content: { type: 'string' },
        tags: {
          oneOf: [{ type: 'array', items: { type: 'string' } }, { type: 'string' }],
        },
      },
      required: ['id', 'content'],
    },
  },
  {
    name: 'delete_note',
    description: '删除当前项目的便签。',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'number' } },
      required: ['id'],
    },
  },
  {
    name: 'list_tags',
    description: '列出当前项目的便签标签及数量。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
]

function json(body: unknown, status = 200, extra?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
      ...extra,
    },
  })
}

function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: '2.0', id, result }
}

function rpcError(id: JsonRpcId, code: number, message: string, data?: unknown) {
  return { jsonrpc: '2.0', id, error: { code, message, ...(data !== undefined ? { data } : {}) } }
}

function toolText(data: unknown, isError = false) {
  return {
    content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }],
    isError,
  }
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value)
  return undefined
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

async function callTool(db: D1Database, project: ProjectRow, name: string, args: Record<string, unknown>) {
  switch (name) {
    case 'get_project':
      return {
        id: project.id,
        name: project.name,
        slug: project.slug,
        is_default: Boolean(project.is_default),
      }
    case 'get_nav':
      return { categories: await listNav(db, project.id) }
    case 'list_categories':
      return { categories: await listCategories(db, project.id) }
    case 'create_category':
      return {
        category: await createCategory(db, project.id, {
          name: asString(args.name),
          description: asString(args.description),
          sort_order: asNumber(args.sort_order),
        }),
      }
    case 'update_category': {
      const id = asNumber(args.id)
      if (!id) throw new StoreError('id 必填')
      return {
        category: await updateCategory(db, project.id, id, {
          name: asString(args.name),
          description: asString(args.description),
          sort_order: asNumber(args.sort_order),
        }),
      }
    }
    case 'delete_category': {
      const id = asNumber(args.id)
      if (!id) throw new StoreError('id 必填')
      await deleteCategory(db, project.id, id)
      return { ok: true }
    }
    case 'list_links':
      return { links: await listLinks(db, project.id) }
    case 'create_link':
      return {
        link: await createLink(db, project.id, {
          category_id: asNumber(args.category_id),
          name: asString(args.name),
          description: asString(args.description),
          url: asString(args.url),
          icon: asString(args.icon),
          sort_order: asNumber(args.sort_order),
        }),
      }
    case 'update_link': {
      const id = asNumber(args.id)
      if (!id) throw new StoreError('id 必填')
      return {
        link: await updateLink(db, project.id, id, {
          category_id: asNumber(args.category_id),
          name: asString(args.name),
          description: asString(args.description),
          url: asString(args.url),
          icon: asString(args.icon),
          sort_order: asNumber(args.sort_order),
        }),
      }
    }
    case 'delete_link': {
      const id = asNumber(args.id)
      if (!id) throw new StoreError('id 必填')
      await deleteLink(db, project.id, id)
      return { ok: true }
    }
    case 'list_notes': {
      const tag = asString(args.tag)?.trim() || undefined
      const [notes, tags] = await Promise.all([
        listNotes(db, project.id, tag),
        listTags(db, project.id),
      ])
      return { notes, tags }
    }
    case 'get_note': {
      const id = asNumber(args.id)
      if (!id) throw new StoreError('id 必填')
      const note = await getNote(db, project.id, id)
      if (!note) throw new StoreError('便签不存在', 404)
      return { note }
    }
    case 'create_note':
      return {
        note: await createNote(db, project.id, {
          content: asString(args.content),
          tags: args.tags,
        }),
      }
    case 'update_note': {
      const id = asNumber(args.id)
      if (!id) throw new StoreError('id 必填')
      return {
        note: await updateNote(db, project.id, id, {
          content: asString(args.content),
          tags: args.tags,
        }),
      }
    }
    case 'delete_note': {
      const id = asNumber(args.id)
      if (!id) throw new StoreError('id 必填')
      await deleteNote(db, project.id, id)
      return { ok: true }
    }
    case 'list_tags':
      return { tags: await listTags(db, project.id) }
    default:
      throw new StoreError(`未知工具: ${name}`, 404)
  }
}

async function handleRpc(db: D1Database, project: ProjectRow, message: JsonRpcRequest) {
  const id = message.id ?? null
  const method = message.method
  if (!method) return rpcError(id, -32600, 'Invalid Request')

  if (method === 'initialize') {
    const requested = String(message.params?.protocolVersion ?? '')
    const protocolVersion = SUPPORTED_VERSIONS.includes(requested) ? requested : LATEST_VERSION
    return rpcResult(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'chuhai-me', version: '1.1.0' },
      instructions:
        '这是出海漂流的数据 MCP。把项目 Token 拼在地址后面即可，例如 /mcp?token=<项目Token>。同一个 MCP 通过不同 Token 读写不同项目的导航、链接和便签。',
    })
  }

  if (method === 'ping') return rpcResult(id, {})

  if (method === 'tools/list') {
    return rpcResult(id, { tools: TOOLS })
  }

  if (method === 'tools/call') {
    const name = String(message.params?.name ?? '')
    const args = (message.params?.arguments ?? {}) as Record<string, unknown>
    if (!name) return rpcError(id, -32602, '缺少工具名')
    try {
      const data = await callTool(db, project, name, args)
      return rpcResult(id, toolText(data))
    } catch (err) {
      const text = err instanceof Error ? err.message : '调用失败'
      return rpcResult(id, toolText(text, true))
    }
  }

  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return null
  }

  if (method.startsWith('notifications/')) return null

  return rpcError(id, -32601, `Method not found: ${method}`)
}

export async function handleMcp(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS })
  }

  if (request.method === 'GET') {
    const accept = request.headers.get('Accept') ?? ''
    if (accept.includes('text/event-stream')) {
      return json({ error: '当前 MCP 为无状态 Streamable HTTP，请使用 POST /mcp' }, 405, {
        Allow: 'POST, OPTIONS',
      })
    }
    return json({
      name: 'chuhai-me',
      transport: 'streamable-http',
      endpoint: '/mcp?token=<project-token>',
      auth: '把 Token 拼在 URL 后面：/mcp?token=<project-token>',
      hint: '一个 MCP 地址，用不同 Token 读写不同项目的数据。',
    })
  }

  if (request.method !== 'POST') {
    return json({ error: 'Method Not Allowed' }, 405, { Allow: 'GET, POST, OPTIONS' })
  }

  if (!env.DB) {
    return json({ error: '未绑定 D1 数据库' }, 503)
  }

  const url = new URL(request.url)
  const token = extractApiToken(
    {
      authorization: request.headers.get('Authorization'),
      apiToken: request.headers.get('X-API-Token'),
      apiKey: request.headers.get('X-API-Key'),
      queryToken: url.searchParams.get('token'),
      pathToken: tokenFromMcpPath(url.pathname),
    },
    'query',
  )
  if (!token) {
    return json({ error: '缺少 Token，请使用 /mcp?token=<token>' }, 401)
  }

  const project = await getProjectByToken(env.DB, token)
  if (!project) {
    return json({ error: 'Token 无效' }, 401)
  }

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return json(rpcError(null, -32700, 'Parse error'), 400)
  }

  if (Array.isArray(payload)) {
    return json(rpcError(null, -32600, '不支持批量请求'), 400)
  }

  const message = payload as JsonRpcRequest
  const isNotification = message.id === undefined && Boolean(message.method)
  const result = await handleRpc(env.DB, project, message)

  if (isNotification || result === null) {
    return new Response(null, { status: 202, headers: CORS_HEADERS })
  }

  return json(result, 200, {
    'MCP-Protocol-Version': request.headers.get('MCP-Protocol-Version') || LATEST_VERSION,
  })
}
