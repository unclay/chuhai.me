export type Env = {
  DB?: D1Database
  ADMIN_PASSWORD?: string
  ADMIN_SECRET?: string
  TOKEN_HASH_SECRET?: string
}

export type ProjectRow = {
  id: string
  name: string
  slug: string
  description: string
  user_note?: string
  status: string
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export type TokenRow = {
  id: string
  project_id: string
  name: string
  token_prefix: string
  token_hash: string
  token_cipher?: string | null
  status: string
  scopes: string
  expires_at: string | null
  last_used_at: string | null
  created_at: string
  revoked_at: string | null
}

export type GlobalTokenRow = {
  id: string
  name: string
  token_prefix: string
  token_hash: string
  token_cipher?: string | null
  status: string
  expires_at: string | null
  last_used_at: string | null
  created_at: string
  revoked_at: string | null
}

export type TableRow = {
  id: string
  project_id: string
  name: string
  slug: string
  description: string
  schema_json: string
  settings_json: string
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export type RecordRow = {
  id: string
  project_id: string
  table_id: string
  data: string
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export type FieldRule = {
  type?: string
  required?: boolean
  description?: string
}

export type TableSchema = Record<string, FieldRule>

export type AuthContext = {
  project: ProjectRow
  token: TokenRow
}

export type McpAuthContext =
  | { kind: 'project'; project: ProjectRow; token: TokenRow }
  | { kind: 'global'; token: GlobalTokenRow }

export type LogSource = 'admin' | 'rest' | 'mcp'
