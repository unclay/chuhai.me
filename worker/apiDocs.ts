import type { TableSchema } from './types'

type PublicTable = {
  id: string
  name: string
  slug: string
  description: string
  schema: Record<string, unknown>
}

function exampleValue(type: string | undefined) {
  if (type === 'number') return 1
  if (type === 'boolean') return false
  if (type === 'date') return '2026-12-23'
  if (type === 'array') return []
  if (type === 'json') return {}
  return 'example'
}

function schemaFields(schema: Record<string, unknown>) {
  return Object.entries(schema ?? {}).map(([name, raw]) => {
    const rule = raw && typeof raw === 'object' ? (raw as TableSchema[string]) : {}
    return {
      name,
      type: rule.type || 'json',
      required: Boolean(rule.required),
      description: rule.description || '',
    }
  })
}

function exampleData(schema: Record<string, unknown>) {
  const fields = schemaFields(schema)
  if (fields.length === 0) return { title: 'example' }
  const data: Record<string, unknown> = {}
  for (const field of fields) data[field.name] = exampleValue(field.type)
  return data
}

function authNote() {
  return {
    header: 'Authorization: Bearer <项目 Token>',
    note: '网页和 REST 必须把 Token 放在 Header 里。不要把 Token 写进前端公开代码；如果网页要给别人用，应由自己的后端代持 Token。REST 不支持 ?token=。',
  }
}

export function buildTableApiDocs(origin: string, table: PublicTable) {
  const base = `${origin}/v1/tables/${table.slug}`
  const fields = schemaFields(table.schema)
  const sample = exampleData(table.schema)
  const filterField = fields[0]?.name || 'title'
  return {
    table: {
      id: table.id,
      name: table.name,
      slug: table.slug,
      description: table.description,
      fields,
    },
    auth: authNote(),
    usage: [
      `网页读写这张表时，请求 ${origin}/v1，并用项目 Token 做 Bearer 认证。`,
      `表标识使用 slug：${table.slug}。`,
      '成功时返回 { success: true, data }；失败时返回 { success: false, error: { code, message } }。',
    ],
    endpoints: [
      {
        action: '列出记录',
        method: 'GET',
        path: `${base}/records?limit=20`,
        query: 'limit、cursor、filter[字段名]=值',
      },
      {
        action: '读取单条',
        method: 'GET',
        path: `${base}/records/{record_id}`,
      },
      {
        action: '创建记录',
        method: 'POST',
        path: `${base}/records`,
        body: { data: sample },
      },
      {
        action: '更新记录',
        method: 'PATCH',
        path: `${base}/records/{record_id}`,
        body: { data: sample },
      },
      {
        action: '删除记录',
        method: 'DELETE',
        path: `${base}/records/{record_id}`,
      },
      {
        action: '统计数量',
        method: 'GET',
        path: `${base}/count`,
      },
    ],
    examples: {
      list: `fetch('${base}/records?limit=20', {\n  headers: { Authorization: 'Bearer <项目 Token>' }\n}).then(res => res.json())`,
      filter: `fetch('${base}/records?filter[${filterField}]=example', {\n  headers: { Authorization: 'Bearer <项目 Token>' }\n}).then(res => res.json())`,
      create: `fetch('${base}/records', {\n  method: 'POST',\n  headers: {\n    Authorization: 'Bearer <项目 Token>',\n    'Content-Type': 'application/json'\n  },\n  body: JSON.stringify({ data: ${JSON.stringify(sample)} })\n}).then(res => res.json())`,
      update: `fetch('${base}/records/{record_id}', {\n  method: 'PATCH',\n  headers: {\n    Authorization: 'Bearer <项目 Token>',\n    'Content-Type': 'application/json'\n  },\n  body: JSON.stringify({ data: ${JSON.stringify(sample)} })\n}).then(res => res.json())`,
    },
  }
}

export function buildEngineApiDocs(origin: string, tables: PublicTable[]) {
  return {
    summary: '这是当前项目的 REST 接口说明，给网页或其他程序读写数据用。',
    base_url: `${origin}/v1`,
    auth: authNote(),
    usage: [
      '先用 GET /v1/project 确认 Token 对应的项目。',
      '再用 GET /v1/tables 查看已建数据表。',
      '网页读写某一张表时，调用 get_api_docs 并传入 table，或直接使用下面列出的表说明。',
      '建表、改表属于引擎管理操作，网页日常读写记录一般只需要记录接口。',
    ],
    endpoints: [
      { action: '当前项目', method: 'GET', path: `${origin}/v1/project` },
      { action: '数据表列表', method: 'GET', path: `${origin}/v1/tables` },
      { action: '创建数据表', method: 'POST', path: `${origin}/v1/tables` },
      { action: '查看数据表', method: 'GET', path: `${origin}/v1/tables/{table}` },
      { action: '修改数据表', method: 'PATCH', path: `${origin}/v1/tables/{table}` },
      { action: '删除数据表', method: 'DELETE', path: `${origin}/v1/tables/{table}` },
    ],
    tables: tables.map((table) => ({
      name: table.name,
      slug: table.slug,
      records: `${origin}/v1/tables/${table.slug}/records`,
    })),
    examples: {
      project: `fetch('${origin}/v1/project', {\n  headers: { Authorization: 'Bearer <项目 Token>' }\n}).then(res => res.json())`,
      tables: `fetch('${origin}/v1/tables', {\n  headers: { Authorization: 'Bearer <项目 Token>' }\n}).then(res => res.json())`,
    },
  }
}
